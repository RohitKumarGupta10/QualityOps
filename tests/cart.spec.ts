import {test,expect} from '@playwright/test';
import {guard} from './safe';
import {attachScreenshot} from './helpers';
import {verifyRegion} from './region';
import {sites,tag} from './inventory';
const india=sites.find(s=>s.slug==='quickheal-india')!;
const base=india.base;

async function checkout(page:import('@playwright/test').Page,context:import('@playwright/test').BrowserContext,info:import('@playwright/test').TestInfo,payment=false){
 test.setTimeout(120_000);
 await guard(context,base);
 try {
  await test.step('Open configured India homepage',async()=>{
   const r=await page.goto(base+'/',{waitUntil:'domcontentloaded'});
   await verifyRegion(page,base+'/',r);
  });
  await test.step('Add Total Security to isolated guest cart',async()=>{
   const cta=page.locator('form[data-product-name="Quick Heal Total Security"] button[type="submit"]').filter({visible:true}).first();
   await expect(cta).toBeEnabled();
   await attachScreenshot(page,info,'1 - product CTA');
   const added=page.waitForResponse(r=>r.url().includes('/checkout/cart/add')&&r.request().method()==='POST',{timeout:35_000});
   await Promise.all([added,cta.click()]);
   const response=await added;
   expect(response.status(),'cart add response').toBeLessThan(400);
  });
  await test.step('Verify cart and checkout without payment',async()=>{
   await page.waitForURL(/\/checkout\//,{timeout:15_000}).catch(()=>{});
   if(!/\/checkout\/?(?:#.*)?$/.test(page.url())){
    const cart=await page.goto(base+'/checkout/cart/',{waitUntil:'domcontentloaded'});
    await verifyRegion(page,base+'/',cart);
    await expect(page.getByText(/Quick Heal Total Security/i).filter({visible:true}).first()).toBeVisible();
    await attachScreenshot(page,info,'2 - cart');
    const checkout=await page.goto(base+'/checkout/',{waitUntil:'domcontentloaded'});
    await verifyRegion(page,base+'/',checkout);
   }
   expect(new URL(page.url()).hostname.replace(/^www\./,''),'checkout must stay on configured India storefront').toBe(new URL(base).hostname.replace(/^www\./,''));
   await expect(page).toHaveURL(/\/checkout\/?(?:#.*)?$/);
   await expect(page.locator('#customer-email, input[type=email], #custom-pay-button').filter({visible:true}).first()).toBeVisible({timeout:30_000});
   if(payment) await expect(page.locator('#custom-pay-button, [data-role=review-save], button').filter({visible:true}).filter({hasText:/pay|payment|proceed/i}).first().or(page.locator('#custom-pay-button').filter({visible:true}).first())).toBeVisible({timeout:15000});
   await attachScreenshot(page,info,'3 - checkout, no customer data entered');
  });
 } catch(error) {
  await attachScreenshot(page,info,'checkout failure');
  throw error;
 }
}
test('[QuickHeal India] Guarded guest cart and checkout (no customer data or payment)'+tag('checkout','P1'), async({page,context},info)=>checkout(page,context,info));
test('[QuickHeal India] Payment control visibility in QA (no click or transaction)'+tag('payment','P1'),async({page,context},info)=>{
 test.skip(process.env.QUALITYOPS_ENV!=='QA OCI','Payment coverage is QA-only');
 await checkout(page,context,info,true);
});
