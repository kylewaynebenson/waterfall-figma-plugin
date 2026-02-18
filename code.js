// code.ts
figma.showUI(__html__, { width: 360, height: 720, themeColors: true });
var currentFont = {
  family: "Inter",
  style: "Regular",
  size: 80,
  letterSpacing: { value: 0, unit: "PIXELS" },
  textCase: "ORIGINAL",
  openTypeFeatures: {}
};
function readFontFromSelection() {
  const sel = figma.currentPage.selection;
  if (sel.length === 0)
    return;
  const node = sel[0];
  if (node.type !== "TEXT")
    return;
  const textNode = node;
  const fontName = textNode.getRangeFontName(0, 1);
  if (fontName === figma.mixed)
    return;
  const fontSize = textNode.getRangeFontSize(0, 1);
  if (fontSize === figma.mixed)
    return;
  const letterSpacing = textNode.getRangeLetterSpacing(0, 1);
  const textCase = textNode.getRangeTextCase(0, 1);
  currentFont = {
    family: fontName.family,
    style: fontName.style,
    size: fontSize,
    letterSpacing: letterSpacing === figma.mixed ? { value: 0, unit: "PIXELS" } : letterSpacing,
    textCase: textCase === figma.mixed ? "ORIGINAL" : textCase,
    openTypeFeatures: {}
  };
  try {
    const features = textNode.getRangeOpenTypeFeatures(0, 1);
    if (features !== figma.mixed) {
      currentFont.openTypeFeatures = features;
    }
  } catch (_) {
  }
  figma.ui.postMessage({
    type: "font-info",
    family: currentFont.family,
    style: currentFont.style,
    size: currentFont.size,
    letterSpacing: currentFont.letterSpacing,
    textCase: currentFont.textCase,
    openTypeFeatures: currentFont.openTypeFeatures,
    width: Math.round(textNode.width)
  });
}
figma.on("selectionchange", readFontFromSelection);
readFontFromSelection();
async function measureWords(words, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures) {
  const fontName = { family: fontFamily, style: fontStyle };
  await figma.loadFontAsync(fontName);
  const textNode = figma.createText();
  textNode.fontName = fontName;
  textNode.fontSize = fontSize;
  textNode.letterSpacing = letterSpacing;
  textNode.textAutoResize = "WIDTH_AND_HEIGHT";
  if (textCase !== "ORIGINAL") {
    textNode.textCase = textCase;
  }
  const results = [];
  const BATCH_SIZE = 200;
  for (let i = 0; i < words.length; i += BATCH_SIZE) {
    const batch = words.slice(i, i + BATCH_SIZE);
    for (const word of batch) {
      textNode.characters = word;
      if (textCase !== "ORIGINAL") {
        textNode.textCase = textCase;
      }
      results.push({ word, width: textNode.width });
    }
    if (words.length > BATCH_SIZE) {
      figma.ui.postMessage({
        type: "measure-progress",
        done: Math.min(i + BATCH_SIZE, words.length),
        total: words.length
      });
    }
  }
  textNode.remove();
  return results;
}
async function measureSingleWord(word, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures) {
  const fontName = { family: fontFamily, style: fontStyle };
  await figma.loadFontAsync(fontName);
  const textNode = figma.createText();
  textNode.fontName = fontName;
  textNode.fontSize = fontSize;
  textNode.letterSpacing = letterSpacing;
  textNode.textAutoResize = "WIDTH_AND_HEIGHT";
  textNode.characters = word;
  if (textCase !== "ORIGINAL") {
    textNode.textCase = textCase;
  }
  const w = textNode.width;
  textNode.remove();
  return w;
}
async function generateWaterfallFrame(words, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures, targetWidth) {
  const fontName = { family: fontFamily, style: fontStyle };
  await figma.loadFontAsync(fontName);
  const frame = figma.createFrame();
  frame.name = `Waterfall \u2014 ${fontFamily} ${fontStyle} \u2014 ${targetWidth}px`;
  frame.layoutMode = "VERTICAL";
  frame.primaryAxisAlignItems = "CENTER";
  frame.counterAxisAlignItems = "CENTER";
  frame.itemSpacing = 4;
  frame.paddingTop = 40;
  frame.paddingBottom = 40;
  frame.paddingLeft = 40;
  frame.paddingRight = 40;
  frame.counterAxisSizingMode = "AUTO";
  frame.primaryAxisSizingMode = "AUTO";
  frame.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
  for (const word of words) {
    const textNode = figma.createText();
    textNode.fontName = fontName;
    textNode.fontSize = fontSize;
    textNode.letterSpacing = letterSpacing;
    textNode.textAutoResize = "WIDTH_AND_HEIGHT";
    textNode.characters = word;
    if (textCase !== "ORIGINAL") {
      textNode.textCase = textCase;
    }
    frame.appendChild(textNode);
  }
  const viewport = figma.viewport.center;
  frame.x = Math.round(viewport.x - frame.width / 2);
  frame.y = Math.round(viewport.y - frame.height / 2);
  figma.currentPage.appendChild(frame);
  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);
  figma.notify(`\u2705 Waterfall generated \u2014 ${words.length} words at ${targetWidth}px`);
}
async function listAvailableFonts() {
  const fonts = await figma.listAvailableFontsAsync();
  const families = {};
  for (const f of fonts) {
    if (!families[f.fontName.family])
      families[f.fontName.family] = [];
    families[f.fontName.family].push(f.fontName.style);
  }
  figma.ui.postMessage({ type: "font-list", families });
}
listAvailableFonts();
figma.ui.onmessage = async (msg) => {
  if (msg.type === "measure-words") {
    const {
      words,
      fontFamily,
      fontStyle,
      fontSize,
      letterSpacing,
      textCase,
      openTypeFeatures,
      targetWidth,
      granularity,
      mustInclude
    } = msg;
    try {
      const measured = await measureWords(
        words,
        fontFamily,
        fontStyle,
        fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {}
      );
      const gran = granularity || 5;
      const quantized = measured.map((m) => ({
        word: m.word,
        width: m.width,
        qWidth: Math.ceil(m.width / gran) * gran
      }));
      const target = targetWidth;
      const qTarget = Math.ceil(target / gran) * gran;
      let matching = quantized.filter((m) => m.qWidth === qTarget);
      if (mustInclude && mustInclude.length > 0) {
        const letters = mustInclude.map((l) => l.toLowerCase().trim()).filter((l) => l.length > 0);
        matching = matching.filter((m) => {
          const lower = m.word.toLowerCase();
          return letters.every((l) => lower.includes(l));
        });
      }
      figma.ui.postMessage({
        type: "measure-results",
        words: matching.map((m) => m.word),
        targetWidth: qTarget
      });
    } catch (err) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }
  if (msg.type === "measure-reference") {
    const { word, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures } = msg;
    try {
      const width = await measureSingleWord(
        word,
        fontFamily,
        fontStyle,
        fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {}
      );
      figma.ui.postMessage({ type: "reference-width", width: Math.round(width) });
    } catch (err) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }
  if (msg.type === "generate-frame") {
    const { words, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures, targetWidth } = msg;
    try {
      await generateWaterfallFrame(
        words,
        fontFamily,
        fontStyle,
        fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {},
        targetWidth
      );
      figma.ui.postMessage({ type: "frame-generated" });
    } catch (err) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }
  if (msg.type === "read-selection") {
    readFontFromSelection();
  }
};
