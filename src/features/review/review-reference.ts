export function isGeneratedReviewReference(reference: string) {
  return /^(?:(?:G|AR|CO|ME|SUB|LEAD)-\d+|(?:PO|SCHED|HIRE|OFF|PAY|EXC)-R-\d+|PO-\d+-\d+|project-demo-\d+)$/i.test(reference);
}
