import { StatusBar } from 'expo-status-bar';
import { useRef, useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, ActivityIndicator, Linking, TextInput } from 'react-native';
import * as Clipboard from 'expo-clipboard';

const SHEET_ID = '1fDuROVjH2zVvv--8sqtlrtYbOUBZKZHH9_Y2_XEexz4';
const SHEETS = ['PREPOSITIONS', 'VERBS', 'ADJECTIVES', 'ADVERB', 'DEMONSTRATIVES', 'NOUNS', 'PP words', 'grounding words'];
const RATING_COLORS = { 1: '#e53935', 2: '#f4511e', 3: '#fbbc04', 4: '#7cb342', 5: '#2e7d32' };

async function fetchSheet(sheetName) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}`;
  const res = await fetch(url);
  const text = await res.text();
  const match = text.match(/setResponse\((.*)\);/s);
  const data = JSON.parse(match[1]);

  const entries = [];
  let currentSubCategory = null;

  for (const row of data.table.rows || []) {
    const c = row.c || [];
    const colA = c[0]?.v?.toString().trim() || null;
    const colB = c[1]?.v ?? null;
    const colC = c[2]?.v?.toString().trim() || null;
    const colD = c[3]?.v?.toString().trim() || null;

    if (colA && !colC) { currentSubCategory = colA; continue; }
    if (!colC) continue;

    entries.push({ subCategory: currentSubCategory, rating: typeof colB === 'number' ? colB : null, word: colC, translation: colD });
  }

  return { name: sheetName, entries };
}

// Parse a markdown or plain-text table pasted from ChatGPT.
// Expects 3 columns: arabic | transliteration | english
function parseTable(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || /^[-|:\s]+$/.test(trimmed)) continue; // skip separator rows
    const cells = trimmed.split('|').map(c => c.trim()).filter(c => c !== '');
    if (cells.length < 3) continue;
    const [arabic, transliteration, english] = cells;
    // Skip header rows
    if (/arabic|transliter|english/i.test(arabic)) continue;
    rows.push({ arabic, transliteration, english });
  }
  return rows;
}

function pickRandom(arr, excludeIndex) {
  if (arr.length === 0) return -1;
  if (arr.length === 1) return 0;
  let idx;
  do { idx = Math.floor(Math.random() * arr.length); } while (idx === excludeIndex);
  return idx;
}

function PracticeTab() {
  const [rawText, setRawText] = useState('');
  const [sentences, setSentences] = useState([]);
  const [parseError, setParseError] = useState('');
  const [mode, setMode] = useState('arabic'); // 'arabic' | 'english'
  const [currentIdx, setCurrentIdx] = useState(-1);
  const [history, setHistory] = useState([]);
  const [revealed, setRevealed] = useState(false);

  function handleSubmit() {
    const parsed = parseTable(rawText);
    if (parsed.length === 0) {
      setParseError('No sentences found. Make sure the table has 3 columns (Arabic | Transliteration | English).');
      return;
    }
    setParseError('');
    setSentences(parsed);
    const idx = Math.floor(Math.random() * parsed.length);
    setCurrentIdx(idx);
    setHistory([]);
    setRevealed(false);
  }

  function handleNext() {
    setHistory(h => [...h, currentIdx]);
    const idx = pickRandom(sentences, currentIdx);
    setCurrentIdx(idx);
    setRevealed(false);
  }

  function handlePrev() {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory(h => h.slice(0, -1));
    setCurrentIdx(prev);
    setRevealed(false);
  }

  useEffect(() => {
    if (sentences.length === 0) return;
    function handleKey(e) {
      if (e.key === ' ') {
        e.preventDefault();
        setRevealed(r => !r);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (!revealed) setRevealed(true);
        else handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [sentences, currentIdx, revealed, handleNext, handlePrev]);

  const sentence = sentences[currentIdx];

  if (sentence) {
    return (
      <View style={styles.practiceContainer}>
        {/* Mode + controls */}
        <View style={styles.practiceHeader}>
          <View style={styles.modeToggle}>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'arabic' && styles.modeBtnActive]}
              onPress={() => { setMode('arabic'); setRevealed(false); }}
            >
              <Text style={[styles.modeBtnText, mode === 'arabic' && styles.modeBtnTextActive]}>Arabic → English</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'english' && styles.modeBtnActive]}
              onPress={() => { setMode('english'); setRevealed(false); }}
            >
              <Text style={[styles.modeBtnText, mode === 'english' && styles.modeBtnTextActive]}>English → Arabic</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.backBtn} onPress={() => setSentences([])}>
            <Text style={styles.backBtnText}>← Edit input</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.practiceCount}>{sentences.length} sentences loaded</Text>

        {/* Card */}
        <View style={styles.card}>
          {mode === 'arabic' ? (
            <>
              <Text style={styles.cardArabic}>{sentence.arabic}</Text>
              <Text style={styles.cardTranslit}>{sentence.transliteration}</Text>
              <View style={styles.revealArea}>
                {revealed
                  ? <Text style={styles.cardEnglish}>{sentence.english}</Text>
                  : <TouchableOpacity style={styles.revealBtn} onPress={() => setRevealed(true)}>
                      <Text style={styles.revealBtnText}>Reveal translation</Text>
                    </TouchableOpacity>
                }
              </View>
            </>
          ) : (
            <>
              <Text style={styles.cardEnglishLarge}>{sentence.english}</Text>
              <View style={styles.revealArea}>
                {revealed
                  ? <>
                      <Text style={styles.cardArabic}>{sentence.arabic}</Text>
                      <Text style={styles.cardTranslit}>{sentence.transliteration}</Text>
                    </>
                  : <TouchableOpacity style={styles.revealBtn} onPress={() => setRevealed(true)}>
                      <Text style={styles.revealBtnText}>Reveal Arabic</Text>
                    </TouchableOpacity>
                }
              </View>
            </>
          )}
        </View>

        <View style={styles.navRow}>
          <TouchableOpacity style={[styles.navBtn, history.length === 0 && styles.navBtnDisabled]} onPress={handlePrev} disabled={history.length === 0}>
            <Text style={styles.navBtnText}>← Back</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.nextBtn} onPress={handleNext}>
            <Text style={styles.nextBtnText}>Next →</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.practiceInput}>
      <Text style={styles.practiceLabel}>Paste a ChatGPT table (Arabic | Transliteration | English)</Text>
      <TextInput
        style={styles.tableInput}
        multiline
        value={rawText}
        onChangeText={setRawText}
        placeholder={"| Arabic sentence | transliteration | English |\n| الجملة | al-jumla | the sentence |"}
        placeholderTextColor="#aaa"
        textAlignVertical="top"
      />
      {parseError ? <Text style={styles.errorText}>{parseError}</Text> : null}
      <TouchableOpacity
        style={[styles.btn, styles.btnBlue, { alignSelf: 'flex-start', marginTop: 12 }]}
        onPress={handleSubmit}
        disabled={!rawText.trim()}
      >
        <Text style={styles.btnText}>Submit</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('vocab');
  const [sheets, setSheets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const scrollRef = useRef(null);
  const sheetOffsets = useRef({});
  const groupOffsets = useRef({});

  async function load() {
    setLoading(true);
    setSelected(new Set());
    const results = [];
    for (const name of SHEETS) {
      const sheet = await fetchSheet(name);
      if (sheet.entries.length > 0) results.push(sheet);
    }
    setSheets(results);
    setLoading(false);
  }

  function toggle(key) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function scrollTo(key) {
    let y;
    if (key.includes('::')) {
      const sheetName = key.split('::')[0];
      y = (sheetOffsets.current[sheetName] ?? 0) + (groupOffsets.current[key] ?? 0);
    } else {
      y = sheetOffsets.current[key];
    }
    if (y != null && scrollRef.current) {
      scrollRef.current.scrollTo({ y, animated: true });
    }
  }

  const allWords = sheets.flatMap(s => s.entries.map(e => e.word));
  const selectedWords = sheets.flatMap(s =>
    s.entries.filter((e, i) => selected.has(`${s.name}-${i}`)).map(e => e.word)
  );

  async function openChatGPT() {
    const prompt =
      `make practice sentences to practice these lemmas: ${selectedWords.join(', ')}\n\n` +
      `try to only use these lemmas and keep sentences simple: ${allWords.join(', ')}`;
    await Clipboard.setStringAsync(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 4000);
    Linking.openURL('https://chatgpt.com/');
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />

      {/* Tabs */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'vocab' && styles.tabActive]}
          onPress={() => setActiveTab('vocab')}
        >
          <Text style={[styles.tabText, activeTab === 'vocab' && styles.tabTextActive]}>Vocabulary</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'practice' && styles.tabActive]}
          onPress={() => setActiveTab('practice')}
        >
          <Text style={[styles.tabText, activeTab === 'practice' && styles.tabTextActive]}>Practice</Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'vocab' ? (
        <View style={[styles.page, { justifyContent: 'center' }]}>
          {/* Main content */}
          <View style={[styles.main, { maxWidth: 520 }]}>
            <View style={styles.header}>
              <TouchableOpacity style={styles.btn} onPress={load} disabled={loading}>
                <Text style={styles.btnText}>{loading ? 'Loading…' : 'Load'}</Text>
              </TouchableOpacity>
              {allWords.length > 0 && (
                <TouchableOpacity style={[styles.btn, styles.btnGreen]} onPress={() => Clipboard.setStringAsync(allWords.join('\n'))}>
                  <Text style={styles.btnText}>Copy all ({allWords.length})</Text>
                </TouchableOpacity>
              )}
              {selectedWords.length > 0 && (
                <TouchableOpacity style={[styles.btn, styles.btnBlue]} onPress={() => Clipboard.setStringAsync(selectedWords.join('\n'))}>
                  <Text style={styles.btnText}>Copy selected ({selectedWords.length})</Text>
                </TouchableOpacity>
              )}
              {selectedWords.length > 0 && (
                <TouchableOpacity style={[styles.btn, styles.btnClear]} onPress={() => setSelected(new Set())}>
                  <Text style={styles.btnText}>Clear selection</Text>
                </TouchableOpacity>
              )}
              {selectedWords.length > 0 && (
                <TouchableOpacity style={[styles.btn, styles.btnChatGPT]} onPress={openChatGPT}>
                  <Text style={styles.btnText}>✨ Generate example sentences</Text>
                </TouchableOpacity>
              )}
            </View>

            {copiedPrompt && (
              <Text style={styles.toast}>Prompt copied — paste it into ChatGPT (⌘V / Ctrl+V)</Text>
            )}

            {loading && <ActivityIndicator style={{ marginTop: 16 }} />}

            <ScrollView ref={scrollRef} style={styles.list}>
              {sheets.map(sheet => (
                <SheetSection
                  key={sheet.name}
                  sheet={sheet}
                  selected={selected}
                  toggle={toggle}
                  onSheetLayout={y => { sheetOffsets.current[sheet.name] = y; }}
                  onGroupLayout={(key, y) => { groupOffsets.current[key] = y; }}
                />
              ))}
            </ScrollView>
          </View>

          {/* TOC sidebar */}
          {sheets.length > 0 && (
            <ScrollView style={styles.toc} showsVerticalScrollIndicator={false}>
              <Text style={styles.tocTitle}>Contents</Text>
              {sheets.map(sheet => {
                const subCategories = [...new Set(sheet.entries.map(e => e.subCategory).filter(Boolean))];
                return (
                  <View key={sheet.name}>
                    <TouchableOpacity onPress={() => scrollTo(sheet.name)} style={styles.tocItem}>
                      <Text style={styles.tocText}>{sheet.name}</Text>
                    </TouchableOpacity>
                    {subCategories.map(sub => (
                      <TouchableOpacity key={sub} onPress={() => scrollTo(`${sheet.name}::${sub}`)} style={styles.tocSubItem}>
                        <Text style={styles.tocSubText}>{sub}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : (
        <View style={[styles.page, { justifyContent: 'center' }]}>
          <View style={[styles.main, { maxWidth: 560 }]}>
            <PracticeTab />
          </View>
        </View>
      )}
    </View>
  );
}

function Checkbox({ checked }) {
  return (
    <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
      {checked && <Text style={styles.checkmark}>✓</Text>}
    </View>
  );
}

function SheetSection({ sheet, selected, toggle, onSheetLayout, onGroupLayout }) {
  const groups = [];
  let current = null;
  for (const entry of sheet.entries) {
    if (!current || current.subCategory !== entry.subCategory) {
      current = { subCategory: entry.subCategory, entries: [] };
      groups.push(current);
    }
    current.entries.push(entry);
  }

  let globalIndex = 0;

  return (
    <View style={styles.sheetSection} onLayout={e => onSheetLayout(e.nativeEvent.layout.y)}>
      <Text style={styles.categoryTitle}>{sheet.name}</Text>
      <View style={[styles.row, styles.colHeader]}>
        <View style={{ width: 20 }} />
        <Text style={styles.colHeaderRating}>#</Text>
        <Text style={styles.colHeaderWord}>Word</Text>
        <Text style={styles.colHeaderTranslation}>Translation</Text>
      </View>
      {groups.map((group, i) => {
        const rows = group.entries.map((entry, j) => {
          const idx = globalIndex++;
          const key = `${sheet.name}-${idx}`;
          return (
            <TouchableOpacity key={j} style={[styles.row, selected.has(key) && styles.rowSelected]} onPress={() => toggle(key)} activeOpacity={0.7}>
              <Checkbox checked={selected.has(key)} />
              {entry.rating != null
                ? <Text style={[styles.rating, { backgroundColor: RATING_COLORS[entry.rating] ?? '#999' }]}>{entry.rating}</Text>
                : <View style={{ width: 24 }} />}
              <Text style={styles.word}>{entry.word}</Text>
              {entry.translation
                ? <Text style={styles.translation}>{entry.translation}</Text>
                : <View style={{ flex: 1 }} />}
            </TouchableOpacity>
          );
        });

        return (
          <View key={i} onLayout={group.subCategory ? e => onGroupLayout(`${sheet.name}::${group.subCategory}`, e.nativeEvent.layout.y) : undefined}>
            {group.subCategory && <Text style={styles.subCategoryTitle}>{group.subCategory}</Text>}
            {rows}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5', paddingTop: 60, alignItems: 'center' },
  // Tabs
  tabs: { flexDirection: 'row', width: '100%', maxWidth: 860, paddingHorizontal: 16, gap: 4, marginBottom: 16, justifyContent: 'center' },
  tab: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#e0e0e0' },
  tabActive: { backgroundColor: '#4285f4' },
  tabText: { fontSize: 14, fontWeight: '600', color: '#555' },
  tabTextActive: { color: '#fff' },
  // Layout
  page: { width: '100%', maxWidth: 860, flex: 1, flexDirection: 'row', paddingHorizontal: 16, gap: 24 },
  main: { flex: 1 },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  btn: { backgroundColor: '#34a853', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  btnGreen: { backgroundColor: '#34a853' },
  btnBlue: { backgroundColor: '#4285f4' },
  btnChatGPT: { backgroundColor: '#10a37f' },
  btnClear: { backgroundColor: '#888' },
  toast: { fontSize: 13, color: '#10a37f', backgroundColor: '#e6f7f3', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 8 },
  btnText: { color: '#fff', fontWeight: '600' },
  list: { flex: 1 },
  sheetSection: { marginBottom: 24 },
  categoryTitle: { fontSize: 18, fontWeight: '700', color: '#1a1a1a', marginBottom: 6, borderBottomWidth: 2, borderBottomColor: '#4285f4', paddingBottom: 4 },
  colHeader: { borderBottomWidth: 1, borderBottomColor: '#ccc', paddingVertical: 4, marginBottom: 2 },
  colHeaderRating: { width: 24, fontSize: 11, fontWeight: '700', color: '#999', textAlign: 'center', flexShrink: 0 },
  colHeaderWord: { flex: 1, fontSize: 11, fontWeight: '700', color: '#999', textTransform: 'uppercase' },
  colHeaderTranslation: { flex: 1, fontSize: 11, fontWeight: '700', color: '#999', textTransform: 'uppercase' },
  subCategoryTitle: { fontSize: 12, fontWeight: '600', color: '#4285f4', marginTop: 12, marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#eee', gap: 8 },
  rowSelected: { backgroundColor: '#e8f5e9' },
  rating: { fontSize: 12, color: '#fff', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, fontWeight: '700', width: 24, textAlign: 'center', flexShrink: 0 },
  translation: { flex: 1, fontSize: 14, color: '#555', writingDirection: 'ltr' },
  word: { flex: 1, fontSize: 17, color: '#1a1a1a', writingDirection: 'rtl' },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: '#bbb', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  checkboxChecked: { backgroundColor: '#4285f4', borderColor: '#4285f4' },
  checkmark: { color: '#fff', fontSize: 13, lineHeight: 16, fontWeight: '700' },
  // TOC sidebar
  toc: { width: 150, paddingTop: 52 },
  tocTitle: { fontSize: 11, fontWeight: '700', color: '#999', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  tocItem: { paddingVertical: 4 },
  tocText: { fontSize: 13, fontWeight: '600', color: '#1a1a1a' },
  tocSubItem: { paddingVertical: 3, paddingLeft: 10 },
  tocSubText: { fontSize: 12, color: '#4285f4' },
  // Practice tab — input screen
  practiceInput: { flex: 1, paddingTop: 8 },
  practiceLabel: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 10 },
  tableInput: {
    height: 280, borderWidth: 1.5, borderColor: '#ccc', borderRadius: 8,
    padding: 12, fontSize: 13, color: '#1a1a1a', backgroundColor: '#fff',
    fontFamily: 'monospace',
  },
  errorText: { color: '#e53935', fontSize: 13, marginTop: 8 },
  // Practice tab — flashcard screen
  practiceContainer: { flex: 1, paddingTop: 8 },
  practiceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modeToggle: { flexDirection: 'row', gap: 6 },
  modeBtn: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: '#4285f4' },
  modeBtnActive: { backgroundColor: '#4285f4' },
  modeBtnText: { fontSize: 13, fontWeight: '600', color: '#4285f4' },
  modeBtnTextActive: { color: '#fff' },
  backBtn: { paddingVertical: 6, paddingHorizontal: 10 },
  backBtnText: { fontSize: 13, color: '#888' },
  practiceCount: { fontSize: 12, color: '#aaa', marginBottom: 20, textAlign: 'center' },
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 32,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
    alignItems: 'center', gap: 16, minHeight: 200, justifyContent: 'flex-start',
  },
  revealArea: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  cardArabic: { fontSize: 28, color: '#1a1a1a', textAlign: 'center', writingDirection: 'rtl', fontWeight: '600' },
  cardTranslit: { fontSize: 16, color: '#666', textAlign: 'center', fontStyle: 'italic' },
  cardEnglish: { fontSize: 18, color: '#4285f4', textAlign: 'center', fontWeight: '500', marginTop: 8 },
  cardEnglishLarge: { fontSize: 24, color: '#1a1a1a', textAlign: 'center', fontWeight: '600' },
  revealBtn: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 24, borderRadius: 8, borderWidth: 1.5, borderColor: '#4285f4' },
  revealBtnText: { color: '#4285f4', fontWeight: '600', fontSize: 14 },
  navRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 28, gap: 12 },
  navBtn: { paddingVertical: 12, paddingHorizontal: 24, borderRadius: 10, borderWidth: 1.5, borderColor: '#4285f4' },
  navBtnDisabled: { borderColor: '#ccc' },
  navBtnText: { color: '#4285f4', fontWeight: '600', fontSize: 15 },
  nextBtn: { backgroundColor: '#4285f4', paddingVertical: 12, paddingHorizontal: 40, borderRadius: 10 },
  nextBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
