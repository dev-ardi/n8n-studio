const fs = require('fs');
for (const f of ['WF_CONTENT_GENERATE.json', 'WF_CONTENT_INGEST.json']) {
  const t = fs.readFileSync(f, 'utf8');
  console.log('---', f);
  console.log('  has-fence-triple:', t.includes('```'));
  console.log('  has-escaped-backtick:', t.includes('\\`'));
  console.log('  CRED placeholder:', t.includes('__CRED_GOOGLE_SHEETS_ID__'));
  console.log('  WF placeholder:', t.includes('__WF_GENERATE_ID__'));
}
const g = JSON.parse(fs.readFileSync('WF_CONTENT_GENERATE.json', 'utf8'));
const http = g.nodes.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
http.forEach((n) => {
  console.log(n.name, '| url=', n.parameters.url, '| bodyLen=', n.parameters.jsonBody.length,
    '| brandInjected=', n.parameters.jsonBody.includes('# Brand System Prompt'),
    '| stagePromptInjected=', n.parameters.jsonBody.includes('# Content Planner Prompt') || n.parameters.jsonBody.includes('# Voice Script Prompt') || n.parameters.jsonBody.includes('# Visual Director Prompt') || n.parameters.jsonBody.includes('# Social Metadata Prompt'));
});
const ing = JSON.parse(fs.readFileSync('WF_CONTENT_INGEST.json', 'utf8'));
const gate = ing.connections['[STATE] READY Gate'];
const exec = ing.nodes.find((n) => n.type === 'n8n-nodes-base.executeWorkflow');
const trig = ing.nodes.find((n) => n.type === 'n8n-nodes-base.googleSheetsTrigger');
console.log('INGEST event=', trig.parameters.event, '| columnsToWatch=', trig.parameters.options.columnsToWatch);
console.log('INGEST gate output lanes=', gate.main.length, '(2 = ada jalur false)');
console.log('INGEST executeWorkflow wfId=', exec.parameters.workflowId, '| typeVersion=', exec.typeVersion);