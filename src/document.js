export const TYPES = ['scene', 'action', 'character', 'dialogue', 'parenthetical', 'transition'];
export const LABELS = { scene: 'Scene heading', action: 'Action', character: 'Character', dialogue: 'Dialogue', parenthetical: 'Parenthetical', transition: 'Transition' };
export const uid = () => crypto.randomUUID();
export const block = (type = 'action', text = '') => ({ id: uid(), type, text });
export function createDocument(title = 'Untitled screenplay', sample = false) {
  return { id: uid(), title, author: '', updatedAt: Date.now(), blocks: sample ? [
    block('transition', 'FADE IN:'),
    block('scene', 'EXT. COASTAL ROAD - DAWN'),
    block('action', 'The world is still blue. A ribbon of road follows the edge of the ocean, disappearing into the morning fog.'),
    block('action', 'A weathered station wagon rounds the bend. One headlight. A surfboard strapped to the roof.'),
    block('scene', 'INT. STATION WAGON - CONTINUOUS'),
    block('action', 'ELLA, 28, drives with the windows down. A folded map rides shotgun. Her phone lights up. She lets it ring.'),
    block('character', 'ELLA'),
    block('parenthetical', '(to herself)'),
    block('dialogue', 'Just a little further.'),
    block('action', 'She turns up the radio. An old song fights through the static.'),
    block('scene', 'EXT. BEACH PARKING LOT - MORNING'),
    block('action', 'The wagon rolls to a stop. Beyond the windshield: an empty beach, an endless horizon. Ella takes a breath.'),
    block('action', 'For the first time in a long time, there is nowhere else she needs to be.')
  ] : [block('scene', 'INT. SOMEWHERE - DAY'), block('action')] };
}
export function nextType(type) {
  return ({ scene: 'action', character: 'dialogue', parenthetical: 'dialogue', dialogue: 'action', transition: 'scene', action: 'action' })[type] || 'action';
}
export function wordCount(doc) {
  return doc.blocks.map(b => b.text).join(' ').trim().split(/\s+/u).filter(Boolean).length;
}
export function estimatePages(doc) {
  // Screenplay pages are approximately 55 lines, with narrower dialogue columns.
  const lines = doc.blocks.reduce((n, b) => n + Math.max(1, b.text.split('\n').reduce((s, line) => s + Math.max(1, Math.ceil(line.length / (['dialogue', 'parenthetical'].includes(b.type) ? 35 : 60))), 0)) + 1, 0);
  return Math.max(1, Math.ceil(lines / 55));
}
export function toFountain(doc) {
  const prefix = { scene: '.', character: '@', transition: '>', action: '!', dialogue: '', parenthetical: '' };
  const title = doc.title.replace(/[\r\n]/g, ' ');
  const author = doc.author.replace(/[\r\n]/g, ' ');
  let output = `Title: ${title}\nCredit: Written by\nAuthor: ${author}\n\n`;
  doc.blocks.forEach((b, i) => {
    const value = ['scene', 'character', 'transition'].includes(b.type) ? b.text.toUpperCase() : b.text;
    const previous = doc.blocks[i - 1];
    const connected = ['dialogue', 'parenthetical'].includes(b.type) && previous && ['character', 'dialogue', 'parenthetical'].includes(previous.type);
    output += (i === 0 ? '' : connected ? '\n' : '\n\n') + prefix[b.type] + value;
  });
  return output + '\n';
}
const SCENE = /^(?:\d+[A-Z]?\.?\s+)?((?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|INT|EXT|EST|I\s*\/\s*E)(?:\.|\s)\s*\S.*?)(?:\s+\d+[A-Z]?\.?)?$/i;
const TRANSITION = /^(?:[A-Z ]+TO:|FADE IN:|FADE OUT[.:]?|FADE TO BLACK[.:]?|CUT TO BLACK[.:]?|SMASH CUT:?|MATCH CUT:?|DISSOLVE:?)$/;
const ENDS_SENTENCE = /[.!?…:;"”'’)\]—–-]$/;
// Page numbers, (MORE) and CONTINUED lines that PDFs repeat on every page.
const PAGE_FURNITURE = /^(?:\d+[A-Z]?\.?|\(?MORE\)?|\(?CONTINUED\)?:?|CONTINUED:?\s*\(\d+\)|\(CONT'D\))$/i;
// A cue is a short all-caps name, optionally followed by extensions such as (V.O.) or (CONT'D).
const isCueText = text => {
  const name = text.replace(/^@/, '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\^$/, '').trim();
  return /^[A-Z0-9][A-Z0-9 .'’\-]{0,29}$/.test(name) && /[A-Z]/.test(name) && name.split(/\s+/).length <= 4
    && !/[.!?:,;]$/.test(name) && /^[A-Z0-9 ._'’()\-^]+$/.test(text) && !TRANSITION.test(text);
};
export function lineCount(source) {
  return source.trim().split(/\r\n?|[\n\u2028\u2029\u0085\u000b\f]/).length;
}
export function fromFountain(source, filename = 'Imported screenplay') {
  const doc = createDocument(filename.replace(/\.[^.]+$/, ''));
  doc.blocks = [];
  const lines = source.replace(/\r\n?|[\u2028\u2029\u0085\u000b\f]/g, '\n').replace(/[\u00a0\u202f\u2007]/g, ' ').split('\n');
  const indentation = line => (line?.match(/^\s*/)?.[0] || '').replace(/\t/g, '    ').length;
  const indentedCue = i => indentation(lines[i]) >= 2 && indentation(lines[i + 1]) > 0 && indentation(lines[i + 1]) < indentation(lines[i]) && isCueText(lines[i].trim());
  const hasIndentedCues = lines.some((_, i) => indentedCue(i));
  const filled = lines.filter(line => line.trim());
  const actionIndent = hasIndentedCues ? Math.min(...filled.map(indentation)) : 0;
  // Text copied from web pages or apps often has no blank lines between elements.
  const compact = !hasIndentedCues && lines.filter(line => !line.trim()).length < filled.length * 0.15;
  let index = 0;
  if (/^(title|author|credit|draft date|contact|copyright|source):/i.test(lines[0] || '')) {
    while (index < lines.length && lines[index].trim()) {
      const match = lines[index].match(/^(title|author):\s*(.*)/i);
      if (match) doc[match[1].toLowerCase()] = match[2];
      index++;
    }
  }
  let inDialogue = false;
  let separated = true;
  let open = false; // the previous line wraps onto this one (PDF and web copies hard-wrap sentences)
  for (; index < lines.length; index++) {
    const text = lines[index].trim();
    if (!text) { inDialogue = false; separated = true; open = false; continue; }
    // Ignore Fountain section, synopsis, note-only and page-break lines, plus page furniture from PDFs.
    if (/^(#|=|\[\[)/.test(text) || PAGE_FURNITURE.test(text)) continue;
    const next = lines[index + 1]?.trim();
    const previous = doc.blocks.at(-1);
    // A hard-wrapped line continues the sentence above it.
    if (open && !separated && ['action', 'dialogue'].includes(previous?.type) && !SCENE.test(text) && !TRANSITION.test(text)
      && !/^[.!@>(]/.test(text) && !(isCueText(text) && next && !/^[a-z]/.test(next))) {
      previous.text += ' ' + text; open = !ENDS_SENTENCE.test(text); continue;
    }
    let type = 'action';
    let value = text;
    const scene = !text.startsWith('!') && !text.startsWith('@') && text.match(SCENE);
    if (/^\.(?![.\s])/.test(text) || scene) {
      type = 'scene'; value = scene ? scene[1].trim() : text.slice(1); inDialogue = false;
    } else if (text.startsWith('!')) { value = text.slice(1); inDialogue = false; }
    else if (text.startsWith('>') && !text.endsWith('<')) { type = 'transition'; value = text.replace(/^>\s*/, ''); inDialogue = false; }
    else if (TRANSITION.test(text)) { type = 'transition'; inDialogue = false; }
    else if (text.startsWith('@') || (isCueText(text) && next && !SCENE.test(next) && !TRANSITION.test(next) && (hasIndentedCues ? indentedCue(index) : separated || compact))) {
      type = 'character'; value = text.replace(/^@/, ''); inDialogue = true;
    } else if (inDialogue && !(hasIndentedCues && indentation(lines[index]) <= actionIndent + 1)) {
      type = /^\(.*\)$/.test(text) ? 'parenthetical' : 'dialogue';
      // Without blank lines, a speech is one line, optionally with parentheticals.
      if (compact && type === 'dialogue' && !/^\(.*\)$/.test(next || '')) inDialogue = false;
    } else inDialogue = false;
    if (!separated && !compact && previous?.type === type && ['action', 'dialogue'].includes(type)) previous.text += '\n' + value;
    else doc.blocks.push(block(type, value));
    open = ['action', 'dialogue'].includes(type) && !ENDS_SENTENCE.test(value);
    separated = false;
  }
  if (!doc.blocks.length) doc.blocks = [block()];
  return doc;
}
export function validateDocument(doc) {
  return doc && typeof doc.id === 'string' && typeof doc.title === 'string' && typeof doc.author === 'string' && Array.isArray(doc.blocks) && doc.blocks.length > 0 && doc.blocks.every(b => typeof b.id === 'string' && TYPES.includes(b.type) && typeof b.text === 'string');
}
