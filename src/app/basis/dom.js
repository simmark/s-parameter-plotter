// basis/dom – DOM-Helfer: Elementzugriff, Escaping, Symbole, Formularbausteine, Hinweise und Dialoge.

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const disabled = value => value ? ' disabled' : '';
const checked = value => value ? ' checked' : '';
const pressed = value => ' aria-pressed="' + Boolean(value) + '"';
const options = (items, selected) => items.map(([key, label]) =>
  '<option value="' + esc(key) + '"' + (String(key) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
const help = '<button class="quiet-button" type="button" data-action="method">Methodik ' + icon('chevron') + '</button>';
const mobile = matchMedia('(max-width: 850px)');
const coarse = matchMedia('(pointer: coarse)');

function textField(label, name, value, placeholder = '', id = '') {
  return '<label class="control"><span>' + esc(label) + '</span><input class="field-input mono" type="text" name="' + esc(name) +
    '" value="' + esc(value) + '" placeholder="' + esc(placeholder) + '" autocomplete="off" inputmode="text"' + (id ? ' id="' + esc(id) + '"' : '') + '></label>';
}

function selectField(label, action, items, value, narrow = false) {
  return '<label class="control' + (narrow ? ' narrow' : '') + '"><span>' + esc(label) +
    '</span><select id="control-' + action + '" data-change="' + action + '">' + options(items, value) + '</select></label>';
}

function actionButton(label, action, value = '', klass = 'button', image = '', attributes = '') {
  return '<button type="button" class="' + klass + '" data-action="' + action + '" data-value="' + esc(value) + '"' +
    attributes + '>' + (image ? icon(image) : '') + esc(label) + '</button>';
}

function iconButton(title, action, value, image, extra = '') {
  return actionButton('', action, value, 'icon-button', image, ' title="' + esc(title) + '" aria-label="' + esc(title) + '"' + extra);
}

// Redraws a part of the page. A focused text field inside keeps the focus, the text the user is typing and its selection (aus der
// Pro-Fassung, SIM-0193): ohne das sprang der Cursor nach jedem Neuaufbau an den Anfang, Suchtext erschien rückwärts („abc“ → „cba“).
// The user's text wins only while the program did not render a new value for the field (its value attribute is unchanged).
function insertHtml(node, html) {
  const el = node.contains(document.activeElement) ? document.activeElement : null, active = el?.id ?? '';
  let text = null;
  try { if (el && typeof el.selectionStart === 'number') text = { tag: el.tagName, value: el.value, rendered: el.defaultValue, start: el.selectionStart, end: el.selectionEnd, dir: el.selectionDirection }; }
  catch { /* a field without a text selection */ }
  node.innerHTML = html;
  const next = active ? $(active) : null;
  if (!next) return;
  next.focus({ preventScroll: true });
  if (!text || next.tagName !== text.tag) return;
  if (next.value === text.rendered && next.value !== text.value) next.value = text.value;
  if (next.value === text.value) try { next.setSelectionRange(text.start, text.end, text.dir || 'none'); } catch { /* type without selection */ }
}

let toastTimer = null;
function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4000);
}

function notice(id, text) {
  const element = $(id);
  element.textContent = text;
  element.hidden = !text;
}

function openDialog(id) {
  const d = $(id);
  if (!d.open) d.showModal();
}

function formError(form, message) {
  const target = form.querySelector('.form-error');
  target.textContent = message;
  target.hidden = !message;
}

const formErrorHtml = '<p class="inline-notice form-error" role="alert" hidden></p>';
const nextTick = () => new Promise(resolve => setTimeout(resolve, 0));

export { $, esc, icon, disabled, checked, pressed, options, help, mobile, coarse, textField, selectField,
  actionButton, iconButton, insertHtml, toast, notice, openDialog, formError, formErrorHtml, nextTick };
