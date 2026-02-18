/// <reference types="@figma/plugin-typings" />
// Waterfall Figma Plugin — Backend (code.ts)
// Measures word widths using Figma's text API and generates waterfall frames.

figma.showUI(__html__, { width: 360, height: 720, themeColors: true });

// ——————————————————————————————————————————————
// State
// ——————————————————————————————————————————————
interface FontState {
  family: string;
  style: string;
  size: number;
  letterSpacing: LetterSpacing;
  textCase: TextCase;
  openTypeFeatures: { [feature: string]: boolean };
}

let currentFont: FontState = {
  family: "Inter",
  style: "Regular",
  size: 80,
  letterSpacing: { value: 0, unit: "PIXELS" },
  textCase: "ORIGINAL",
  openTypeFeatures: {},
};

// ——————————————————————————————————————————————
// Selection listener — read font from selected text
// ——————————————————————————————————————————————
function readFontFromSelection() {
  const sel = figma.currentPage.selection;
  if (sel.length === 0) return;

  const node = sel[0];
  if (node.type !== "TEXT") return;

  const textNode = node as TextNode;

  // Handle mixed fonts — just take the first character's font
  const fontName = textNode.getRangeFontName(0, 1);
  if (fontName === figma.mixed) return;

  const fontSize = textNode.getRangeFontSize(0, 1);
  if (fontSize === figma.mixed) return;

  const letterSpacing = textNode.getRangeLetterSpacing(0, 1);
  const textCase = textNode.getRangeTextCase(0, 1);

  currentFont = {
    family: (fontName as FontName).family,
    style: (fontName as FontName).style,
    size: fontSize as number,
    letterSpacing: letterSpacing === figma.mixed ? { value: 0, unit: "PIXELS" } : letterSpacing as LetterSpacing,
    textCase: textCase === figma.mixed ? "ORIGINAL" : textCase as TextCase,
    openTypeFeatures: {},
  };

  // Try to read OT features
  try {
    const features = textNode.getRangeOpenTypeFeatures(0, 1);
    if (features !== figma.mixed) {
      currentFont.openTypeFeatures = features as { [feature: string]: boolean };
    }
  } catch (_) { /* older API may not support this */ }

  figma.ui.postMessage({
    type: "font-info",
    family: currentFont.family,
    style: currentFont.style,
    size: currentFont.size,
    letterSpacing: currentFont.letterSpacing,
    textCase: currentFont.textCase,
    openTypeFeatures: currentFont.openTypeFeatures,
    width: Math.round(textNode.width),
  });
}

figma.on("selectionchange", readFontFromSelection);

// Send initial selection info
readFontFromSelection();

// ——————————————————————————————————————————————
// Measure words
// ——————————————————————————————————————————————
async function measureWords(
  words: string[],
  fontFamily: string,
  fontStyle: string,
  fontSize: number,
  letterSpacing: LetterSpacing,
  textCase: TextCase,
  openTypeFeatures: { [feature: string]: boolean }
): Promise<{ word: string; width: number }[]> {
  const fontName: FontName = { family: fontFamily, style: fontStyle };
  await figma.loadFontAsync(fontName);

  const textNode = figma.createText();
  textNode.fontName = fontName;
  textNode.fontSize = fontSize;
  textNode.letterSpacing = letterSpacing;
  textNode.textAutoResize = "WIDTH_AND_HEIGHT";

  // Apply text case
  if (textCase !== "ORIGINAL") {
    textNode.textCase = textCase;
  }

  // Note: openTypeFeatures are read-only on TextNode in the current Figma API.
  // They are inherited from the font and cannot be set programmatically via setRange.

  const results: { word: string; width: number }[] = [];
  const BATCH_SIZE = 200;

  for (let i = 0; i < words.length; i += BATCH_SIZE) {
    const batch = words.slice(i, i + BATCH_SIZE);
    for (const word of batch) {
      textNode.characters = word;

      // Re-apply text case for the new characters
      if (textCase !== "ORIGINAL") {
        textNode.textCase = textCase;
      }

      results.push({ word, width: textNode.width });
    }

    // Report progress
    if (words.length > BATCH_SIZE) {
      figma.ui.postMessage({
        type: "measure-progress",
        done: Math.min(i + BATCH_SIZE, words.length),
        total: words.length,
      });
    }
  }

  textNode.remove();
  return results;
}

// ——————————————————————————————————————————————
// Measure a single reference word
// ——————————————————————————————————————————————
async function measureSingleWord(
  word: string,
  fontFamily: string,
  fontStyle: string,
  fontSize: number,
  letterSpacing: LetterSpacing,
  textCase: TextCase,
  openTypeFeatures: { [feature: string]: boolean }
): Promise<number> {
  const fontName: FontName = { family: fontFamily, style: fontStyle };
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

// ——————————————————————————————————————————————
// Generate waterfall frame on canvas
// ——————————————————————————————————————————————
async function generateWaterfallFrame(
  words: string[],
  fontFamily: string,
  fontStyle: string,
  fontSize: number,
  letterSpacing: LetterSpacing,
  textCase: TextCase,
  openTypeFeatures: { [feature: string]: boolean },
  targetWidth: number
) {
  const fontName: FontName = { family: fontFamily, style: fontStyle };
  await figma.loadFontAsync(fontName);

  // Create a frame
  const frame = figma.createFrame();
  frame.name = `Waterfall — ${fontFamily} ${fontStyle} — ${targetWidth}px`;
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

  // Position near viewport center
  const viewport = figma.viewport.center;
  frame.x = Math.round(viewport.x - frame.width / 2);
  frame.y = Math.round(viewport.y - frame.height / 2);

  figma.currentPage.appendChild(frame);
  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);

  figma.notify(`✅ Waterfall generated — ${words.length} words at ${targetWidth}px`);
}

// ——————————————————————————————————————————————
// List available fonts
// ——————————————————————————————————————————————
async function listAvailableFonts() {
  const fonts = await figma.listAvailableFontsAsync();
  // Group by family → styles
  const families: { [family: string]: string[] } = {};
  for (const f of fonts) {
    if (!families[f.fontName.family]) families[f.fontName.family] = [];
    families[f.fontName.family].push(f.fontName.style);
  }
  figma.ui.postMessage({ type: "font-list", families });
}

listAvailableFonts();

// ——————————————————————————————————————————————
// Message handler
// ——————————————————————————————————————————————
figma.ui.onmessage = async (msg: any) => {
  if (msg.type === "measure-words") {
    const {
      words, fontFamily, fontStyle, fontSize,
      letterSpacing, textCase, openTypeFeatures,
      targetWidth, granularity, mustInclude
    } = msg;

    try {
      const measured = await measureWords(
        words, fontFamily, fontStyle, fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {}
      );

      // Quantize and group
      const gran = granularity || 5;
      const quantized = measured.map(m => ({
        word: m.word,
        width: m.width,
        qWidth: Math.ceil(m.width / gran) * gran,
      }));

      const target = targetWidth;
      const qTarget = Math.ceil(target / gran) * gran;

      let matching = quantized.filter(m => m.qWidth === qTarget);

      // Must-include filter
      if (mustInclude && mustInclude.length > 0) {
        const letters = mustInclude.map((l: string) => l.toLowerCase().trim()).filter((l: string) => l.length > 0);
        matching = matching.filter(m => {
          const lower = m.word.toLowerCase();
          return letters.every((l: string) => lower.includes(l));
        });
      }

      figma.ui.postMessage({
        type: "measure-results",
        words: matching.map(m => m.word),
        targetWidth: qTarget,
      });
    } catch (err: any) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }

  if (msg.type === "measure-reference") {
    const { word, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures } = msg;
    try {
      const width = await measureSingleWord(
        word, fontFamily, fontStyle, fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {}
      );
      figma.ui.postMessage({ type: "reference-width", width: Math.round(width) });
    } catch (err: any) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }

  if (msg.type === "generate-frame") {
    const { words, fontFamily, fontStyle, fontSize, letterSpacing, textCase, openTypeFeatures, targetWidth } = msg;
    try {
      await generateWaterfallFrame(
        words, fontFamily, fontStyle, fontSize || 80,
        letterSpacing || { value: 0, unit: "PIXELS" },
        textCase || "ORIGINAL",
        openTypeFeatures || {},
        targetWidth
      );
      figma.ui.postMessage({ type: "frame-generated" });
    } catch (err: any) {
      figma.ui.postMessage({ type: "measure-error", error: err.message || String(err) });
    }
  }

  if (msg.type === "read-selection") {
    readFontFromSelection();
  }
};
