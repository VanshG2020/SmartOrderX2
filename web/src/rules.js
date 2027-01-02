const DAY=86400000;
// Manu's rule: only Accepted orders created 0 to 30 days before the reference date can be cancelled.
// Both dates are read as UTC calendar days, the same way the API reads them.
export function canCancel(order,refDate){
 if(order.status!=='Accepted')return false;
 const ref=Date.parse(refDate),created=Date.parse(String(order.created_at).slice(0,10));
 if(Number.isNaN(ref)||Number.isNaN(created))return false;
 const diff=(ref-created)/DAY;
 return diff>=0&&diff<=30;
}
