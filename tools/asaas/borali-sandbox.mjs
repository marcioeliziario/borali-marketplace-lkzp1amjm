// Only the synthetic merchant. No orders, commissions, payouts or storefront changes.
export async function probe(inspect) {
  const r=await inspect('borali')
  if(r.environment!=='sandbox'||r.product!=='borali'||r.scope!=='merchant_monthly'||
     r.customerMatched!==true||r.state!=='price_pending'||r.grantsAccess!==false)
    throw Error('Invalid Borali sandbox contract')
  return {product:'borali',environment:'sandbox',merchantMatched:true,storeChanged:false,
    billingBlocked:true,reason:'price_pending'}
}
