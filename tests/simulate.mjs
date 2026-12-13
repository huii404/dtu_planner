import fs from 'node:fs';
import assert from 'node:assert/strict';
const api = await import(process.argv[2] || '../helper/courseSearch.js');
const {codes,rows}=JSON.parse(fs.readFileSync(new URL('./schedule.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const {findValidSchedules,creditSummary,parseScheduleSessions,hasScheduleConflict,buildExcelExport}=api;
// Hypothetical split only. The exported file contains a total, not credits per course.
const credits=[2,2,3,3,3,2,1,3];
for(const c of rows){
  c.scheduleText=c.times.join(' ');
  if(c.courseCode==='POS 351') c.scheduleText+=' 13:00 -16:15 Tuần hủy: T2: Hủy 26, 27, 28';
  c.sessions=parseScheduleSessions(c.scheduleText,c.weeks,{roomLines:c.room.split(' / '),campusLines:c.campus.split(' / '),defaultCampus:c.campus.split(' / ')[0]});
}
assert.equal(rows.reduce((n,c)=>n+c.sessions.length,0),16);
for(const [i,c] of rows.entries()) for(const other of rows.slice(i+1)) assert(!hasScheduleConflict(c.sessions,other.sessions));
const fake=(courseCode,section,type,time,slotsLeft=10)=>({courseCode,className:courseCode+' '+section,type,slotsLeft,regCode:courseCode.replace(' ','')+'SIM001',sessions:parseScheduleSessions(time,'21--30'),weeks:'21--30',scheduleText:time});
const ds=(t,n)=>fake('DS 371','A','LEC',t,n);
const cs=(t,s='A1')=>[fake('CS 434','A','LEC','T4: 13:00 -15:00'),fake('CS 434',s,'LAB',t)];
const free='T4: 15:15 -17:15', lab='T3: 07:00 -09:00', lec='T2: 07:00 -09:00';
const scenarios=[
 ['Excel',[],14],['Free',[ds('T5: 15:15 -17:15'),...cs(free)],19],
 ['LEC+LAB conflicts',[ds(lec),...cs(lab)],16],
 ['Two conflicts',[ds(lec),...cs('T3: 13:00 -15:00')],14],
 ['Full + wrong pair',[ds(free,0),...cs(free,'B1')],14],
 ['Cancelled weeks',[{...ds('T2: 17:45 -21:00'),weeks:'26--28',sessions:parseScheduleSessions('T2: 17:45 -21:00','26--28')},...cs(free)],19],
 ['Internal conflict',[ds(free),...cs('T4: 13:00 -15:00')],16]
];
for(const [title,extra,want] of scenarios){
 const input=codes.map((courseCode,i)=>({courseCode,credits:credits[i],classes:rows.concat(extra).filter(c=>c.courseCode===courseCode)}));
 let r;const times=[];
 for(let i=0;i<110;i++){const start=performance.now();r=findValidSchedules(input);if(i>=10)times.push(performance.now()-start)}
 const combo=r.combinations[0], total=creditSummary(combo).total;
 console.log(title,total,r.emptyCourses,'p95',times.sort((a,b)=>a-b)[94].toFixed(3),r.exclusions||'');
 assert.equal(total,title==='Cancelled weeks' && process.env.BASELINE ? 17 : want);
 if(!process.env.BASELINE){
   if(title==='Two conflicts'){
     assert.deepEqual(r.emptyCourses,['DS 371','CS 434']);
     assert.match(r.exclusions[1].reason,/LAB.*CS 252 B/);
     const notices=['MÔ PHỎNG — giờ hai môn bị loại và tín chỉ từng môn là giả định.',...r.exclusions.map(x=>x.courseCode+' — '+x.reason)];
     const bytes=await buildExcelExport([combo],new Map(),{notices}).arrayBuffer();
     fs.writeFileSync(new URL('./conflicts.xlsx',import.meta.url),new Uint8Array(bytes));
   }
   if(title==='Internal conflict') assert.match(r.exclusions[0].reason,/cùng nhóm trùng giờ/);
   if(title==='Full + wrong pair') assert.match(r.exclusions[1].reason,/cùng nhóm với LEC/);
 }
 if(title==='Excel'){
   assert.equal(combo.length,9);assert.equal(api.registrationPlan(combo).length,6);
   const bytes=await buildExcelExport([combo],new Map(),{notices:['MÔ PHỎNG — phân bổ tín chỉ, thứ tự phòng nhiều buổi là giả định.']}).arrayBuffer();
   fs.writeFileSync(new URL('./simulation.xlsx',import.meta.url),new Uint8Array(bytes));
 }
}
