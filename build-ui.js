// build-ui.js
// Injects word list files into ui.html, replacing placeholders.
const fs = require('fs');
const path = require('path');

const WORD_DIR = path.join(__dirname, 'words');
const UI_TEMPLATE = path.join(__dirname, 'ui-template.html');
const OUTPUT = path.join(__dirname, 'ui.html');

function escapeForTemplate(str) {
  // Escape backticks and ${} for embedding inside template literal
  return str.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
}

let html = fs.readFileSync(UI_TEMPLATE, 'utf-8');

const wordFiles = {
  'WORDS_LATIN_PLACEHOLDER': 'words.txt',
  'WORDS_CYRILLIC_PLACEHOLDER': 'words-cyrillic.txt',
  'WORDS_GREEK_PLACEHOLDER': 'words-greek.txt',
  'WORDS_LATIN_EXTENDED_PLACEHOLDER': 'words-latin-extended.txt',
};

for (const [placeholder, filename] of Object.entries(wordFiles)) {
  const filePath = path.join(WORD_DIR, filename);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf-8');
    html = html.replace(placeholder, escapeForTemplate(content));
    console.log(`✅ Injected ${filename} (${content.split('\n').length} lines)`);
  } else {
    console.warn(`⚠️  Missing ${filePath}, leaving placeholder.`);
  }
}

fs.writeFileSync(OUTPUT, html, 'utf-8');
console.log(`\n✅ Built ${OUTPUT}`);
