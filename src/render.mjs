// Writes the five files from the mapped workflow. Same input, same files: easy to diff and version.
import { clock, slugify } from './util.mjs';
import { paragraphs } from './transcript.mjs';
import { reachable, route } from './graph.mjs';

const L = {
  en: {
    goal: 'Goal', before: 'Before you start', inputs: 'Ask for these first', tools: 'Tools', concepts: 'Key concepts', steps: 'Steps', pitfalls: 'Common mistakes',
    done: 'Done when', takeaways: 'Takeaways', source: 'Source', class: { ai: 'AI-assisted', auto: 'Automatable', human: 'Human' },
    check: { approval: 'Get approval before continuing', judgement: 'An expert must decide this', legal: 'Needs legal review', payment: 'Involves a payment: confirm the amount first', sensitive: 'Uses credentials or personal data: confirm first' },
    checkpoint: 'Checkpoint', stop: 'Stop and wait for the user to confirm.', person: 'A person does this step. Tell the user what to do and wait.', expected: 'Expected', decision: 'Decision', why: 'Purpose',
    how: 'Follow the steps in order. After each one, check the expected result before moving on. At a checkpoint, stop and ask the user. If something here does not match what you see, say so instead of guessing.',
    transcript: 'For exact wording or missing detail, search the full transcript in', unverified: 'moment not confirmed',
    sop: 'Standard operating procedure', purpose: 'Purpose', who: 'Who does this', procedure: 'Procedure', step: 'Step', action: 'Action', handled: 'Handled by', result: 'Result', approvals: 'Approvals and controls', checklist: 'Final checklist', video: 'Video', by: 'by', none: 'None', version: 'Version', updated: 'Updated', noApprovals: 'No step needs approval.',
    pIntro: 'You are helping me with this process', pAsk: 'First, ask me for', pRules: 'Rules', pTask: 'Begin by confirming what you need from me, then start with step 1.',
    choices: 'Where the videos disagree', tTitle: 'Transcript', tAuto: 'Automatic captions: names may be misspelled.', tSpeech: 'Transcribed on this computer: names may be misspelled.', next: 'Next', goto: 'go to step {n}', finish: 'finish', otherwise: 'Otherwise',
  },
  es: {
    goal: 'Objetivo', before: 'Antes de empezar', inputs: 'Pregunta esto primero', tools: 'Herramientas', concepts: 'Conceptos clave', steps: 'Pasos', pitfalls: 'Errores comunes',
    done: 'Terminado cuando', takeaways: 'Ideas para llevar', source: 'Fuente', class: { ai: 'Con IA', auto: 'Automatizable', human: 'Persona' },
    check: { approval: 'Pide aprobación antes de continuar', judgement: 'Un experto debe decidir esto', legal: 'Necesita revisión legal', payment: 'Implica un pago: confirma el monto primero', sensitive: 'Usa credenciales o datos personales: confirma primero' },
    checkpoint: 'Punto de control', stop: 'Detente y espera a que el usuario confirme.', person: 'Este paso lo hace una persona. Dile al usuario qué hacer y espera.', expected: 'Resultado esperado', decision: 'Decisión', why: 'Propósito',
    how: 'Sigue los pasos en orden. Después de cada uno, comprueba el resultado esperado antes de avanzar. En un punto de control, detente y pregunta al usuario. Si algo no coincide con lo que ves, dilo en lugar de adivinar.',
    transcript: 'Para las palabras exactas o detalles que falten, busca en la transcripción completa en', unverified: 'momento sin confirmar',
    sop: 'Procedimiento operativo estándar', purpose: 'Propósito', who: 'Quién lo hace', procedure: 'Procedimiento', step: 'Paso', action: 'Acción', handled: 'A cargo de', result: 'Resultado', approvals: 'Aprobaciones y controles', checklist: 'Lista final', video: 'Video', by: 'de', none: 'Ninguno', version: 'Versión', updated: 'Actualizado', noApprovals: 'Ningún paso necesita aprobación.',
    pIntro: 'Me vas a ayudar con este proceso', pAsk: 'Primero, pregúntame', pRules: 'Reglas', pTask: 'Empieza confirmando lo que necesitas de mí y luego sigue con el paso 1.',
    choices: 'Donde los videos no coinciden', tTitle: 'Transcripción', tAuto: 'Subtítulos automáticos: puede haber nombres mal escritos.', tSpeech: 'Transcrito en esta computadora: puede haber nombres mal escritos.', next: 'Sigue', goto: 've al paso {n}', finish: 'termina', otherwise: 'En otro caso',
  },
};

export const FILES = ['SKILL.md', 'SOP.md', 'prompt.txt', 'agent.json', 'transcript.md'];
export const labels = (f) => L[(f.lang || 'en').split('-')[0]] || L.en;

export function momentUrl(source, t) {
  const s = Math.max(0, Math.floor(t || 0));
  return source.kind === 'youtube' ? `https://youtu.be/${source.id}?t=${s}` : source.url || '';
}
const videoOf = (f, key) => { const i = (f.videos || []).findIndex((v) => v.key === key); return i < 0 ? null : { n: i + 1, source: f.videos[i].source }; };
export const sourceOf = (f, s) => (f.videos ? videoOf(f, s.v)?.source || null : f.source);
const cite = (f, s) => {
  const src = sourceOf(f, s); if (!src || src.timed === false || (!f.videos && !src.timed)) return '';
  const url = momentUrl(src, s.t), text = `${clock(s.t)}${f.videos ? `, ${labels(f).video.toLowerCase()} ${videoOf(f, s.v).n}` : ''}`;
  return url ? `[${text}](${url})` : `[${text}]`;
};
const bullets = (a) => a.map((x) => `- ${x}`).join('\n');
const section = (title, body) => (body ? `## ${title}\n\n${body}\n\n` : '');
const fence = (c) => { const t = c.content.includes('```') ? '````' : '```'; return `${t}${/^[\w+#-]*$/.test(c.language) ? c.language : ''}\n${c.content.trimEnd()}\n${t}`; };
const cell = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const link = (t) => (/^https?:\/\//.test(t.url) ? `[${t.name}](${t.url})` : t.name);
const one = (s, l) => `${s.url ? `[${s.title}](${s.url})` : s.title}${s.channel ? ` ${l.by} ${s.channel}` : ''}`;
const used = (f) => f.videos.map((v, i) => ({ v, n: i + 1 })).filter((x) => (f.built || []).includes(x.v.key));
const credit = (f, l) => (f.videos ? used(f).map(({ v, n }) => { const gave = f.workflow.contributions?.find((c) => c.v === v.key)?.summary; return `${n}. ${one(v.source, l)}${gave ? `. ${gave}` : ''}`; }).join('\n') : one(f.source, l));
const choices = (f, l) => (f.workflow.conflicts || []).map((c) => `- **${c.topic}:** ${c.choice} ${c.why}`).join('\n');

/** "If it is a refund: go to step 5. Otherwise: finish." Empty when the flow just continues. */
function nextText(steps, i, l) {
  const r = route(steps, i); if (!r) return '';
  if (!r.length) return l.finish;
  return r.map((x) => { const go = x.step ? l.goto.replace('{n}', x.step) : l.finish; return x.when ? `${x.when}: ${go}` : r.length > 1 ? `${l.otherwise}: ${go}` : go; }).join('. ');
}

export function skillMd(f) {
  const w = f.workflow, l = labels(f), name = slugify(w.name);
  const desc = w.description.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  let o = `---\nname: ${name}\ndescription: ${JSON.stringify(desc)}\nmetadata:\n  source: ${JSON.stringify(f.videos ? used(f).map((x) => x.v.source.url || x.v.source.title).join(' ') : f.source.url || f.source.title)}\n  generator: skilltube\n---\n\n# ${w.title}\n\n${l.how}\n\n`;
  o += section(l.goal, w.goal) + section(l.before, bullets(w.prerequisites));
  o += section(l.inputs, bullets(w.inputs.map((i) => `**${i.name}**: ${i.description}`)));
  o += section(l.tools, bullets(w.tools.map((t) => `**${link(t)}**: ${t.purpose}`)));
  o += section(l.concepts, bullets(w.concepts.map((c) => `**${c.term}**: ${c.explanation}`)));
  o += `## ${l.steps}\n\n`;
  w.steps.forEach((s, i) => {
    o += `### ${i + 1}. ${s.title}\n\n\`${l.class[s.class]}\`${cite(f, s) ? ` · ${cite(f, s)}${s.verified ? '' : ` (${l.unverified})`}` : ''}\n\n`;
    if (s.checkpoint !== 'none') o += `> ✋ **${l.checkpoint}:** ${l.check[s.checkpoint]}. ${l.stop}\n\n`;
    else if (s.class === 'human') o += `> ✋ ${l.person}\n\n`;
    if (s.why) o += `${s.why}\n\n`;
    if (s.instructions.length) o += `${bullets(s.instructions)}\n\n`;
    for (const c of s.code) if (c.content.trim()) o += `${fence(c)}\n\n`;
    if (s.decision) o += `**${l.decision}:** ${s.decision}\n\n`;
    if (s.expected) o += `**${l.expected}:** ${s.expected}\n\n`;
    const nx = nextText(w.steps, i, l); if (nx) o += `**${l.next}:** ${nx}.\n\n`;
  });
  o += section(l.pitfalls, bullets(w.pitfalls));
  o += section(l.choices, choices(f, l));
  o += section(l.done, w.done_when.map((d) => `- [ ] ${d}`).join('\n'));
  o += section(l.source, `${credit(f, l)}\n\n${l.transcript} [references/transcript.md](references/transcript.md).`);
  return `${o.trimEnd()}\n`;
}

export function sopMd(f) {
  const w = f.workflow, l = labels(f);
  const stops = w.steps.map((s, i) => [s, i + 1]).filter(([s]) => s.checkpoint !== 'none');
  let o = `# ${w.title}\n\n${l.sop} · ${l.version} ${f.version || 1} · ${l.updated} ${new Date(f.updatedAt || f.createdAt).toISOString().slice(0, 10)}\n\n`;
  o += section(l.purpose, w.goal) + section(l.who, w.audience) + section(l.before, bullets([...w.prerequisites, ...w.inputs.map((i) => `${i.name}: ${i.description}`)]));
  o += section(l.tools, bullets(w.tools.map((t) => `${link(t)}: ${t.purpose}`)));
  o += `## ${l.procedure}\n\n| ${l.step} | ${l.action} | ${l.handled} | ${l.result} | ${l.video} |\n|---|---|---|---|---|\n`;
  w.steps.forEach((s, i) => { o += `| ${i + 1} | ${cell(s.title)} | ${l.class[s.class]}${s.checkpoint !== 'none' ? ' ✋' : ''} | ${cell(s.expected)} | ${cite(f, s)} |\n`; });
  o += '\n';
  w.steps.forEach((s, i) => {
    o += `### ${l.step} ${i + 1}. ${s.title}\n\n${s.why ? `${s.why}\n\n` : ''}${s.instructions.map((x, n) => `${n + 1}. ${x}`).join('\n')}\n\n`;
    for (const c of s.code) if (c.content.trim()) o += `${fence(c)}\n\n`;
    if (s.decision) o += `**${l.decision}:** ${s.decision}\n\n`;
    const nx = nextText(w.steps, i, l); if (nx) o += `**${l.next}:** ${nx}.\n\n`;
  });
  o += section(l.approvals, stops.length ? bullets(stops.map(([s, n]) => `**${l.step} ${n}, ${s.title}:** ${l.check[s.checkpoint]}.`)) : l.noApprovals);
  o += section(l.pitfalls, bullets(w.pitfalls)) + section(l.checklist, w.done_when.map((d) => `- [ ] ${d}`).join('\n')) + section(l.choices, choices(f, l)) + section(l.takeaways, bullets(w.takeaways)) + section(l.source, credit(f, l));
  return `${o.trimEnd()}\n`;
}

export function promptTxt(f) {
  const w = f.workflow, l = labels(f);
  let o = `${l.pIntro}: ${w.title}.\n\n${l.goal}: ${w.goal}\n\n`;
  if (w.inputs.length) o += `${l.pAsk}:\n${bullets(w.inputs.map((i) => `${i.name}: ${i.description}`))}\n\n`;
  if (w.tools.length) o += `${l.tools}: ${w.tools.map((t) => t.name).join(', ')}\n\n`;
  o += `${l.steps}:\n`;
  w.steps.forEach((s, i) => {
    o += `\n${i + 1}. ${s.title} (${l.class[s.class]})\n${s.instructions.map((x) => `   - ${x}`).join('\n')}\n`;
    for (const c of s.code) if (c.content.trim()) o += `${c.content.trim().split('\n').map((x) => `     ${x}`).join('\n')}\n`;
    if (s.decision) o += `   ${l.decision}: ${s.decision}\n`;
    if (s.expected) o += `   ${l.expected}: ${s.expected}\n`;
    const nx = nextText(w.steps, i, l); if (nx) o += `   ${l.next}: ${nx}\n`;
    if (s.checkpoint !== 'none') o += `   ${l.checkpoint.toUpperCase()}: ${l.check[s.checkpoint]}. ${l.stop}\n`;
    else if (s.class === 'human') o += `   ${l.person}\n`;
  });
  o += `\n${l.pRules}:\n- ${l.how}\n${bullets(w.pitfalls)}\n`;
  if (w.done_when.length) o += `\n${l.done}:\n${bullets(w.done_when)}\n`;
  return `${o}\n${l.pTask}\n`;
}

export function agentJson(f) {
  const w = f.workflow, l = labels(f);
  const cfg = {
    name: slugify(w.name), title: w.title, description: w.description, version: `${f.version || 1}.0.0`, language: f.lang || 'en',
    instructions: `${w.goal} ${l.how}`,
    inputs: { type: 'object', properties: Object.fromEntries(w.inputs.map((i) => [slugify(i.name, 'input').replace(/-/g, '_'), { type: 'string', title: i.name, description: i.description }])) },
    tools: w.tools.map((t) => ({ name: t.name, purpose: t.purpose, ...(t.url ? { url: t.url } : {}) })),
    steps: w.steps.map((s, i) => ({
      id: i + 1, title: s.title, mode: { ai: 'ai_assisted', auto: 'automated', human: 'human_required' }[s.class], instructions: s.instructions,
      ...(s.code.length ? { code: s.code } : {}), ...(s.decision ? { decision: s.decision } : {}), expected: s.expected,
      next: route(w.steps, i) || [{ step: i + 1 < w.steps.length ? i + 2 : null, when: '' }],
      requires_confirmation: s.checkpoint !== 'none' || s.class === 'human',
      source: { seconds: Math.floor(s.t), ...(sourceOf(f, s)?.url ? { url: momentUrl(sourceOf(f, s), s.t) } : {}), quote: s.quote, verified: !!s.verified },
    })),
    checkpoints: w.steps.map((s, i) => ({ step: i + 1, type: s.checkpoint, message: l.check[s.checkpoint] })).filter((c) => c.type !== 'none'),
    success_criteria: w.done_when, quality: f.review ? { overall: f.review.overall, clarity: f.review.clarity, specificity: f.review.specificity, safety: f.review.safety, testability: f.review.testability } : null,
    ...(f.videos ? { sources: used(f).map(({ v }) => ({ title: v.source.title, url: v.source.url || null, channel: v.source.channel || null })) } : { source: { title: f.source.title, url: f.source.url || null, channel: f.source.channel || null } }),
  };
  return `${JSON.stringify(cfg, null, 2)}\n`;
}

export function transcriptMd(f, cues) {
  if (f.videos) { // One file, one part per video.
    const l = labels(f);
    return `# ${l.tTitle}: ${f.source.title}\n\n${used(f).map(({ v, n }) => transcriptMd({ source: v.source, lang: f.lang }, cues[v.key] || []).replace(/^## /gm, '### ').replace(/^# .*\n/, `## ${l.video} ${n}: ${v.source.title}\n`)).join('\n')}`;
  }
  const l = labels(f), s = f.source;
  const note = s.captions === 'asr' ? l.tAuto : s.captions === 'speech' ? l.tSpeech : '';
  let next = 0;
  const ch = s.chapters || [];
  const body = paragraphs(cues).map((p) => {
    let head = '';
    while (next < ch.length && ch[next].t <= p.t + 1) head = `## ${ch[next++].title}\n\n`;
    const url = momentUrl(s, p.t);
    return `${head}${s.timed ? (url ? `[${clock(p.t)}](${url}) ` : `[${clock(p.t)}] `) : ''}${p.text}`;
  }).join('\n\n');
  return `# ${l.tTitle}: ${s.title}\n\n${credit(f, l)}${note ? `\n\n_${note}_` : ''}\n\n${body}\n`;
}

export const renderAll = (f, cues) => ({ 'SKILL.md': skillMd(f), 'SOP.md': sopMd(f), 'prompt.txt': promptTxt(f), 'agent.json': agentJson(f), 'transcript.md': transcriptMd(f, cues) });

const RISKY = [/curl[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z)?sh/i, /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i, /\bsudo\b/, /\bchmod\s+777\b/, /--dangerously|--no-verify|--force\b/i, /\bDROP\s+(TABLE|DATABASE)\b/i];
/** Checks that need no AI. Returns notes for the reviewer and marks risky steps. */
export function lint(w, timed = true) {
  const notes = [], live = reachable(w.steps);
  w.steps.forEach((s, i) => {
    if ((typeof timed === 'function' ? timed(s) : timed) && !s.verified) notes.push(`Step ${i + 1}: its quote was not found word for word in the transcript. Copy the exact words where it is taught.`);
    if (!live.has(s.id)) notes.push(`Step ${i + 1} is never reached from the first step.`);
    if (!s.expected.trim()) notes.push(`Step ${i + 1} has no expected result.`);
    if (!s.instructions.length) notes.push(`Step ${i + 1} has no instructions.`);
    const risky = s.code.some((c) => RISKY.some((r) => r.test(c.content))) || s.instructions.some((x) => RISKY.slice(0, 2).some((r) => r.test(x)));
    s.risky = risky;
    if (risky && s.checkpoint === 'none') { s.checkpoint = 'approval'; notes.push(`Step ${i + 1} runs a risky command, so an approval checkpoint was added.`); }
  });
  return notes;
}
