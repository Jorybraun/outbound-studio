import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {diagnose} from "./monitor";
import {monitor,recent} from "./journal";
import {runPipeline,starter,validate} from "../../app/preview/pipeline/tools";
import {sources} from "../../app/preview/pipeline/sources";
import catalogTool from "./studio_catalog";
import previewTool from "./studio_preview";
import monitorTool from "./studio_monitor";
import watch from "./studio_watch";

test("load the Eve tools and schedule without a provider session",()=>{
 for (const tool of [catalogTool,previewTool,monitorTool,watch]) assert.ok(tool);
});
test("field repairs match the healthy control and never modify a gate",()=>{
 for(const s of sources){
   const ok=diagnose(s.id,"normal");
   const broken=diagnose(s.id,"renamed");
   assert.equal(ok.result,"healthy");assert.equal(broken.result,"review");
   assert.equal(broken.before,0);assert.equal(broken.after,ok.before);
   assert.equal(broken.proposal?.binding,broken.finding?.observed);
   assert.deepEqual(broken.proposal?.stages,broken.original.stages);
   const pipeline=starter(s);
   const result=runPipeline(pipeline);
   assert.equal(result.stops.size+result.complete,result.rows.length);
   for(const {id,optional} of s.checks){
     if(optional)continue;
     assert.throws(()=>validate({...pipeline,stages:pipeline.stages.map(stage=>({...stage,rules:stage.rules.filter(r=>r!==id)}))}));
     assert.equal(result.stages.at(-1)!.passed.some(row=>row.failed.includes(id)),false);
   }
 }
 assert.throws(()=>diagnose("unknown","renamed"));
});
test("two rehearsals retain one scoped lesson and distinct run IDs",()=>{
 const cwd=process.cwd();
 try{
  process.chdir(mkdtempSync(join(tmpdir(),"studio-monitor-test-")));
  const a=monitor("hiring","renamed","schedule"),b=monitor("hiring","renamed","schedule");
  assert.equal(a.learned,true);assert.equal(b.learned,false);assert.notEqual(a.runId,b.runId);
  assert.equal(recent("hiring").work.length,2);assert.equal(recent("hiring").lessons.length,1);
  assert.equal(recent("support").work.length,0);
 }finally{process.chdir(cwd)}
});
