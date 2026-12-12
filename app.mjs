import {review, filing} from './engine.mjs'

const byId = id => document.getElementById(id)
const claims = byId('claims')
const example = claims.value
const format = value => value.toLocaleString('en-US', {maximumFractionDigits:8})
const element = (tag, text, cls='') => {
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}
byId('source').href=filing
let results=[]
function render(){
  const strict=byId('exact').checked
  results=review(claims.value,strict)
  byId('rule').textContent=strict ? 'Every digit must agree with the unrounded calculation.' :
    'Allows half a unit in the last decimal place shown, including ties. For example, 35% allows ±0.5 percentage points.'
  byId('export').disabled=!results.length
  byId('counts').replaceChildren(...['Match','Mismatch','Unsupported'].map(status=>{
    const item=element('div',status,status)
    item.prepend(element('b',results.filter(r=>r.status===status).length))
    return item
  }))
  const area=byId('results')
  area.replaceChildren()
  if (!results.length) area.append(element('p','Enter a claim or load the example to get started.'))
  const first=results.find(r=>r.status==='Mismatch') || results[0]
  for(const r of results){
    const card=element('details','','card')
    card.open=r===first
    const title=element('summary','','result')
    title.append(element('span',r.input),element('span',r.status,'tag '+r.status))
    const body=element('div','','body')
    if(r.reason) body.append(element('p',r.reason))
    else{
      const unit=r.unit==='%'?'percentage points':r.unit
      body.append(element('strong',format(r.expected)+' '+r.unit+' expected'),
        element('p','Claim minus expected: '+format(r.difference)+' '+unit),
        element('code',r.formula+' = '+format(r.expected)+' '+r.unit))
      if(r.hint) body.append(element('b',r.hint))
      for(const row of r.evidence){
        body.append(element('p','FY'+row.year+' · '+row.name+' · $'+format(row.amount)+'m'))
      }
      const link=element('a','Open 10-K · page '+r.evidence[0].page+' ↗')
      link.href=filing
      link.target='_blank'
      link.rel='noopener noreferrer'
      body.append(link)
    }
    card.append(title,body)
    area.append(card)
  }
}
claims.oninput=render
byId('round').onchange=byId('exact').onchange=render
byId('reset').onclick=()=>{claims.value=example;byId('round').checked=true;render()}
byId('export').onclick=()=>{
  const report={issuer:'Apple Inc.',filing,rule:byId('exact').checked?'exact':'half last place inclusive',results}
  const link=element('a','')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  link.download='apple-claim-review.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
render()
