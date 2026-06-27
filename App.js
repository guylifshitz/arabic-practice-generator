import { StatusBar } from "expo-status-bar";
import { useRef, useState, useEffect } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  TextInput,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
import * as Clipboard from "expo-clipboard";

const SHEET_ID = "1fDuROVjH2zVvv--8sqtlrtYbOUBZKZHH9_Y2_XEexz4";
const SHEETS = [
  "PREPOSITIONS",
  "VERBS",
  "ADJECTIVES",
  "ADVERB",
  "DEMONSTRATIVES",
  "NOUNS",
  "PP words",
  "grounding words",
];
const RATING_COLORS = {
  1: "#e53935",
  2: "#f4511e",
  3: "#fbbc04",
  4: "#7cb342",
  5: "#2e7d32",
};
const GOOGLE_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? "YOUR_CLIENT_ID_HERE";
const AZURE_TTS_KEY = process.env.EXPO_PUBLIC_AZURE_TTS_KEY;
const AZURE_TTS_REGION = process.env.EXPO_PUBLIC_AZURE_TTS_REGION ?? "eastus";

async function speakAzureTTS(text, voice) {
  if (!AZURE_TTS_KEY) return;
  const lang = voice.startsWith("ar") ? "ar" : "he";
  const ssml = `<speak version='1.0' xml:lang='${lang}'><voice name='${voice}'>${text}</voice></speak>`;
  const res = await fetch(
    `https://${AZURE_TTS_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": AZURE_TTS_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-16khz-128kbitrate-mono-mp3",
      },
      body: ssml,
    },
  );
  if (!res.ok) throw new Error(`TTS error ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.play();
  audio.onended = () => URL.revokeObjectURL(url);
}

function SpeakButton({ text, voice }) {
  const [busy, setBusy] = useState(false);
  if (!AZURE_TTS_KEY) return null;
  async function handlePress() {
    if (busy) return;
    setBusy(true);
    try {
      await speakAzureTTS(text, voice);
    } catch (e) {
      console.error("TTS:", e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <TouchableOpacity style={[styles.speakBtn, busy && styles.speakBtnBusy]} onPress={handlePress}>
      <Text style={styles.speakBtnText}>{busy ? "▶" : "♪"}</Text>
    </TouchableOpacity>
  );
}

function getColors(dark) {
  return dark
    ? {
        bg: "#121212",
        surface: "#1e1e1e",
        card: "#252525",
        border: "#3a3a3a",
        borderLight: "#2a2a2a",
        text: "#e8e8e8",
        textMuted: "#999",
        textFaint: "#5a5a5a",
        tabInactive: "#2a2a2a",
        tabTextInactive: "#999",
        rowSelected: "#1a3329",
        checkboxBorder: "#555",
        ratingEmptyBorder: "#555",
        ratingEmptyText: "#666",
        ratingClearBg: "#3a3a3a",
        ratingClearText: "#bbb",
        tocText: "#e0e0e0",
        inputBg: "#1e1e1e",
        inputBorder: "#3a3a3a",
        signedInBg: "#1a2d27",
        toastBg: "#1a2d27",
        toastErrorBg: "#2d1a1a",
        toastErrorText: "#ef9a9a",
      }
    : {
        bg: "#f5f5f5",
        surface: "#fff",
        card: "#fff",
        border: "#ccc",
        borderLight: "#eee",
        text: "#1a1a1a",
        textMuted: "#555",
        textFaint: "#999",
        tabInactive: "#e0e0e0",
        tabTextInactive: "#555",
        rowSelected: "#e8f5e9",
        checkboxBorder: "#bbb",
        ratingEmptyBorder: "#ccc",
        ratingEmptyText: "#bbb",
        ratingClearBg: "#ddd",
        ratingClearText: "#555",
        tocText: "#1a1a1a",
        inputBg: "#fff",
        inputBorder: "#ccc",
        signedInBg: "#e6f7f3",
        toastBg: "#e6f7f3",
        toastErrorBg: "#fdecea",
        toastErrorText: "#c62828",
      };
}

async function fetchSheet(sheetName) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}&headers=0`;
  const res = await fetch(url);
  const text = await res.text();
  const match = text.match(/setResponse\((.*)\);/s);
  const data = JSON.parse(match[1]);

  const entries = [];
  let currentSubCategory = null;

  for (let i = 0; i < (data.table.rows || []).length; i++) {
    const row = data.table.rows[i];
    const c = row.c || [];
    const colA = c[0]?.v?.toString().trim() || null;
    const colB = c[1]?.v ?? null;
    const colC = c[2]?.v?.toString().trim() || null;
    const colD = c[3]?.v?.toString().trim() || null;

    if (colA && !colC) {
      currentSubCategory = colA;
      continue;
    }
    if (!colC) continue;

    entries.push({
      subCategory: currentSubCategory,
      rating: typeof colB === "number" ? colB : null,
      word: colC,
      translation: colD,
      sheetRow: i + 1,
    });
  }

  return { name: sheetName, entries };
}

// Parse a markdown or plain-text table pasted from ChatGPT.
// Expects 4 columns: arabic | transliteration | hebrew | english
function parseTable(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || /^[-|:\s]+$/.test(trimmed)) continue; // skip separator rows
    const cells = trimmed
      .split("|")
      .map((c) => c.trim())
      .filter((c) => c !== "");
    if (cells.length < 3) continue;
    const [arabic, transliteration, col3, col4] = cells;
    // Skip header rows
    if (/arabic|transliter|english|hebrew/i.test(arabic)) continue;
    // Support both 3-col (no hebrew) and 4-col tables
    const hebrew = col4 != null ? col3 : null;
    const english = col4 != null ? col4 : col3;
    rows.push({ arabic, transliteration, hebrew, english });
  }
  return rows;
}

function pickRandom(arr, excludeIndex) {
  if (arr.length === 0) return -1;
  if (arr.length === 1) return 0;
  let idx;
  do {
    idx = Math.floor(Math.random() * arr.length);
  } while (idx === excludeIndex);
  return idx;
}

function PracticeTab({ dark, accessToken }) {
  const C = getColors(dark);
  const [rawText, setRawText] = useState("");
  const [sentences, setSentences] = useState([]);
  const [parseError, setParseError] = useState("");
  const [mode, setMode] = useState("arabic"); // 'arabic' | 'english'
  const [currentIdx, setCurrentIdx] = useState(-1);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [revealed, setRevealed] = useState(false);
  const [saveStatus, setSaveStatus] = useState(""); // "saving" | "saved" | ""

  async function ensurePracticeSheet() {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: "Practice" } } }] }),
      },
    );
  }

  async function loadPracticeText() {
    try {
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/Practice!A1`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) return;
      const data = await res.json();
      const text = data.values?.[0]?.[0];
      if (text) {
        setRawText(text);
        applyText(text);
      }
    } catch {
      // silently ignore — load is best-effort
    }
  }

  function applyText(text) {
    const parsed = parseTable(text);
    if (parsed.length === 0) return;
    setSentences(parsed);
    setCurrentIdx(Math.floor(Math.random() * parsed.length));
    setHistory([]);
    setFuture([]);
    setRevealed(false);
  }

  async function savePracticeText(text) {
    setSaveStatus("saving");
    try {
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/Practice!A1?valueInputOption=RAW`;
      const opts = {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: [[text]] }),
      };
      let res = await fetch(url, opts);
      if (res.status === 400 || res.status === 404) {
        await ensurePracticeSheet();
        res = await fetch(url, opts);
      }
      setSaveStatus(res.ok ? "saved" : "");
      if (res.ok) setTimeout(() => setSaveStatus(""), 2000);
    } catch {
      setSaveStatus("");
    }
  }

  useEffect(() => {
    if (accessToken) loadPracticeText();
  }, [accessToken]);

  function handleSubmit() {
    const parsed = parseTable(rawText);
    if (parsed.length === 0) {
      setParseError(
        "No sentences found. Make sure the table has 4 columns (Arabic | Transliteration | Hebrew | English).",
      );
      return;
    }
    setParseError("");
    applyText(rawText);
    if (accessToken) savePracticeText(rawText);
  }

  function handleNext() {
    setHistory((h) => [...h, currentIdx]);
    if (future.length > 0) {
      setCurrentIdx(future[0]);
      setFuture((f) => f.slice(1));
    } else {
      const idx = pickRandom(sentences, currentIdx);
      setCurrentIdx(idx);
    }
    setRevealed(false);
  }

  function handlePrev() {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [currentIdx, ...f]);
    setCurrentIdx(prev);
    setRevealed(false);
  }

  useEffect(() => {
    if (sentences.length === 0) return;
    function handleKey(e) {
      if (e.key === " ") {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!revealed) setRevealed(true);
        else handleNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [sentences, currentIdx, revealed, handleNext, handlePrev]);

  const sentence = sentences[currentIdx];

  if (sentence) {
    return (
      <View style={styles.practiceContainer}>
        {/* Header: back | segmented control | count badge */}
        <View style={styles.practiceHeader}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setSentences([])}>
            <Text style={[styles.backBtnText, { color: C.textMuted }]}>← Edit</Text>
          </TouchableOpacity>

          <View style={[styles.segmentedControl, { backgroundColor: C.tabInactive }]}>
            <TouchableOpacity
              style={[styles.segment, mode === "arabic" && [styles.segmentActive, { backgroundColor: C.surface }]]}
              onPress={() => { setMode("arabic"); setRevealed(false); }}
            >
              <Text style={[styles.segmentText, { color: mode === "arabic" ? C.text : C.textMuted }]}>
                AR → EN
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segment, mode === "english" && [styles.segmentActive, { backgroundColor: C.surface }]]}
              onPress={() => { setMode("english"); setRevealed(false); }}
            >
              <Text style={[styles.segmentText, { color: mode === "english" ? C.text : C.textMuted }]}>
                EN → AR
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.countBadge, { backgroundColor: C.tabInactive }]}>
            <Text style={[styles.countBadgeText, { color: C.textMuted }]}>{sentences.length}</Text>
          </View>
        </View>

        {/* Card */}
        <View style={[styles.card, { backgroundColor: C.card }]}>

          {mode === "arabic" ? (
            <>
              <View style={styles.cardPromptSection}>
                <View style={styles.cardTextRow}>
                  <Text style={[styles.cardArabic, { color: C.text }]}>{sentence.arabic}</Text>
                  <SpeakButton text={sentence.arabic} voice="ar-PS-TaimNeural" />
                </View>
                <Text style={styles.cardTranslit}>{sentence.transliteration}</Text>
              </View>

              <View style={[styles.cardDivider, { backgroundColor: C.borderLight }]} />

              <View style={styles.revealArea}>
                {revealed ? (
                  <View style={styles.cardAnswerSection}>
                    {sentence.hebrew ? (
                      <View style={styles.cardTextRow}>
                        <Text style={styles.cardHebrew}>{sentence.hebrew}</Text>
                        <SpeakButton text={sentence.hebrew} voice="he-IL-AvriNeural" />
                      </View>
                    ) : null}
                    <Text style={styles.cardEnglish}>{sentence.english}</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.revealBtn}
                    onPress={() => setRevealed(true)}
                  >
                    <Text style={styles.revealBtnText}>Reveal translation</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          ) : (
            <>
              <View style={styles.cardPromptSection}>
                <Text style={[styles.cardEnglishLarge, { color: C.text }]}>{sentence.english}</Text>
              </View>

              <View style={[styles.cardDivider, { backgroundColor: C.borderLight }]} />

              <View style={styles.revealArea}>
                {revealed ? (
                  <View style={styles.cardAnswerSection}>
                    <View style={styles.cardTextRow}>
                      <Text style={[styles.cardArabic, { color: C.text }]}>{sentence.arabic}</Text>
                      <SpeakButton text={sentence.arabic} voice="ar-PS-TaimNeural" />
                    </View>
                    <Text style={styles.cardTranslit}>{sentence.transliteration}</Text>
                    {sentence.hebrew ? (
                      <View style={[styles.cardTextRow, { marginTop: 4 }]}>
                        <Text style={styles.cardHebrew}>{sentence.hebrew}</Text>
                        <SpeakButton text={sentence.hebrew} voice="he-IL-AvriNeural" />
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.revealBtn}
                    onPress={() => setRevealed(true)}
                  >
                    <Text style={styles.revealBtnText}>Reveal Arabic</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}
        </View>

        {/* Navigation */}
        <View style={styles.navRow}>
          <TouchableOpacity
            style={[styles.navBtn, { borderColor: C.border, opacity: history.length === 0 ? 0.3 : 1 }]}
            onPress={handlePrev}
            disabled={history.length === 0}
          >
            <Text style={[styles.navBtnText, { color: C.textMuted }]}>←</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.nextBtn} onPress={handleNext}>
            <Text style={styles.nextBtnText}>Next →</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.keyHints, { color: C.textFaint }]}>
          Space · reveal{"   "}← back{"   "}→ next
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.practiceInput}>
      <Text style={[styles.practiceLabel, { color: C.text }]}>
        Paste a ChatGPT table (Arabic | Transliteration | Hebrew | English)
      </Text>
      <TextInput
        style={[
          styles.tableInput,
          {
            backgroundColor: C.inputBg,
            borderColor: C.inputBorder,
            color: C.text,
          },
        ]}
        multiline
        value={rawText}
        onChangeText={setRawText}
        placeholder={
          "| Arabic sentence | transliteration | Hebrew | English |\n| الجملة | al-jumla | הַמִּשְׁפָּט | the sentence |"
        }
        placeholderTextColor={C.textFaint}
        textAlignVertical="top"
      />
      {parseError ? <Text style={styles.errorText}>{parseError}</Text> : null}
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12, gap: 12 }}>
        <TouchableOpacity
          style={[styles.btn, styles.btnBlue, { alignSelf: "flex-start" }]}
          onPress={handleSubmit}
          disabled={!rawText.trim()}
        >
          <Text style={styles.btnText}>Submit</Text>
        </TouchableOpacity>
        {saveStatus ? (
          <Text style={{ color: C.textMuted, fontSize: 13 }}>
            {saveStatus === "saving" ? "Saving…" : "✓ Saved"}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default function App() {
  const systemScheme = useColorScheme();
  const [dark, setDark] = useState(systemScheme === "dark");
  const C = getColors(dark);
  const { width } = useWindowDimensions();
  const isSmall = width < 640;

  const [activeTab, setActiveTab] = useState("vocab");
  const [sheets, setSheets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [accessToken, setAccessToken] = useState(null);
  const [ratingError, setRatingError] = useState("");
  const [tocOpen, setTocOpen] = useState(false);
  const scrollRef = useRef(null);
  const sheetOffsets = useRef({});
  const groupOffsets = useRef({});
  const tokenClientRef = useRef(null);

  useEffect(() => {
    if (GOOGLE_CLIENT_ID === "YOUR_CLIENT_ID_HERE") return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: "https://www.googleapis.com/auth/spreadsheets",
        callback: (response) => {
          if (response.access_token) setAccessToken(response.access_token);
        },
      });
    };
    document.head.appendChild(script);
    return () => {
      if (document.head.contains(script)) document.head.removeChild(script);
    };
  }, []);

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

  async function updateRating(sheetName, sheetRow, newRating) {
    const range = `${sheetName}!B${sheetRow}`;
    try {
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ values: [[newRating ?? ""]] }),
        },
      );
      const body = await res.text();
      console.log("updateRating", { range, status: res.status, body });
      if (res.status === 401) {
        setAccessToken(null);
        setRatingError("Session expired — please sign in again.");
        setTimeout(() => setRatingError(""), 4000);
        return;
      }
      if (!res.ok) {
        setRatingError(`Failed to update rating (${res.status}): ${body}`);
        setTimeout(() => setRatingError(""), 6000);
        return;
      }
      setSheets((prev) =>
        prev.map((s) =>
          s.name !== sheetName
            ? s
            : {
                ...s,
                entries: s.entries.map((e) =>
                  e.sheetRow === sheetRow ? { ...e, rating: newRating } : e,
                ),
              },
        ),
      );
    } catch {
      setRatingError("Network error — could not update rating.");
      setTimeout(() => setRatingError(""), 4000);
    }
  }

  function toggle(key) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function scrollTo(key) {
    let y;
    if (key.includes("::")) {
      const sheetName = key.split("::")[0];
      y =
        (sheetOffsets.current[sheetName] ?? 0) +
        (groupOffsets.current[key] ?? 0);
    } else {
      y = sheetOffsets.current[key];
    }
    if (y != null && scrollRef.current) {
      scrollRef.current.scrollTo({ y, animated: true });
    }
  }

  const allWords = sheets.flatMap((s) => s.entries.map((e) => e.word));
  const selectedWords = sheets.flatMap((s) =>
    s.entries
      .filter((e, i) => selected.has(`${s.name}-${i}`))
      .map((e) => e.word),
  );

  async function openChatGPT() {
    const prompt =
      `Write practice sentences in Palestinian and Hebrew. Output a table with arabic, arabic transliteration, hebrew with nikud, english translation. \n\n` +
      `Make practice sentences to practice these lemmas: ${selectedWords.join(", ")}\n\n` +
      `Try to only use these lemmas and keep sentences simple: ${allWords.join(", ")}`;
    await Clipboard.setStringAsync(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 4000);
    Linking.openURL("https://chatgpt.com/");
  }

  return (
    <View style={[styles.container, { backgroundColor: C.bg }]}>
      <StatusBar style={dark ? "light" : "dark"} />

      {/* Tabs */}
      <View style={[styles.tabs, isSmall && { justifyContent: "space-between" }]}>
        {!isSmall && <View style={{ flex: 1 }} />}
        <View style={styles.tabsCenter}>
          <TouchableOpacity
            style={[
              styles.tab,
              isSmall && styles.tabSmall,
              activeTab === "vocab"
                ? styles.tabActive
                : { backgroundColor: C.tabInactive },
            ]}
            onPress={() => setActiveTab("vocab")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "vocab"
                  ? styles.tabTextActive
                  : { color: C.tabTextInactive },
              ]}
            >
              Vocabulary
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.tab,
              isSmall && styles.tabSmall,
              activeTab === "practice"
                ? styles.tabActive
                : { backgroundColor: C.tabInactive },
            ]}
            onPress={() => setActiveTab("practice")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "practice"
                  ? styles.tabTextActive
                  : { color: C.tabTextInactive },
              ]}
            >
              Practice
            </Text>
          </TouchableOpacity>
        </View>
        <View
          style={{
            flex: isSmall ? 0 : 1,
            alignItems: "flex-end",
            flexDirection: "row",
            justifyContent: "flex-end",
            gap: 8,
          }}
        >
          {GOOGLE_CLIENT_ID !== "YOUR_CLIENT_ID_HERE" &&
            (accessToken ? (
              <View
                style={[styles.signedIn, { backgroundColor: C.signedInBg }]}
              >
                <Text style={styles.signedInText}>Signed in ✓</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.tab, styles.btnSignIn]}
                onPress={() => tokenClientRef.current?.requestAccessToken()}
              >
                <Text style={[styles.tabText, { color: "#fff" }]}>Sign in</Text>
              </TouchableOpacity>
            ))}
          <TouchableOpacity
            style={[styles.tab, { backgroundColor: C.tabInactive }]}
            onPress={() => setDark((d) => !d)}
          >
            <Text style={styles.tabText}>{dark ? "☀️" : "🌙"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === "vocab" ? (
        <View style={[styles.page, { justifyContent: "center" }]}>
          {/* Main content */}
          <View style={[styles.main, { maxWidth: 520 }]}>
            <View style={styles.header}>
              <TouchableOpacity
                style={styles.btn}
                onPress={load}
                disabled={loading}
              >
                <Text style={styles.btnText}>
                  {loading ? "Loading…" : "Load"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnGreen, allWords.length === 0 && styles.btnInvisible]}
                onPress={() => Clipboard.setStringAsync(allWords.join("\n"))}
                disabled={allWords.length === 0}
              >
                <Text style={styles.btnText}>
                  Copy all ({allWords.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnBlue, selectedWords.length === 0 && styles.btnInvisible]}
                onPress={() => Clipboard.setStringAsync(selectedWords.join("\n"))}
                disabled={selectedWords.length === 0}
              >
                <Text style={styles.btnText}>
                  Copy selected ({selectedWords.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnClear, selectedWords.length === 0 && styles.btnInvisible]}
                onPress={() => setSelected(new Set())}
                disabled={selectedWords.length === 0}
              >
                <Text style={styles.btnText}>Clear selection</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnChatGPT, selectedWords.length === 0 && styles.btnInvisible]}
                onPress={openChatGPT}
                disabled={selectedWords.length === 0}
              >
                <Text style={styles.btnText}>
                  ✨ Generate example sentences
                </Text>
              </TouchableOpacity>
            </View>

            {copiedPrompt && (
              <Text style={[styles.toast, { backgroundColor: C.toastBg }]}>
                Prompt copied — paste it into ChatGPT (⌘V / Ctrl+V)
              </Text>
            )}
            {ratingError ? (
              <Text
                style={[
                  styles.toast,
                  styles.toastError,
                  { backgroundColor: C.toastErrorBg, color: C.toastErrorText },
                ]}
              >
                {ratingError}
              </Text>
            ) : null}

            {loading && (
              <ActivityIndicator
                style={{ marginTop: 16 }}
                color={dark ? "#aaa" : "#4285f4"}
              />
            )}

            {/* Inline TOC for small screens */}
            {isSmall && sheets.length > 0 && (
              <View style={{ marginBottom: 8 }}>
                <TouchableOpacity
                  style={[
                    styles.tocToggleBtn,
                    { backgroundColor: C.tabInactive },
                  ]}
                  onPress={() => setTocOpen((o) => !o)}
                >
                  <Text style={[styles.tocToggleBtnText, { color: C.tocText }]}>
                    {tocOpen ? "▲ Hide contents" : "▼ Contents"}
                  </Text>
                </TouchableOpacity>
                {tocOpen && (
                  <View
                    style={[
                      styles.tocInline,
                      { backgroundColor: C.surface, borderColor: C.border },
                    ]}
                  >
                    {sheets.map((sheet) => {
                      const subCategories = [
                        ...new Set(
                          sheet.entries
                            .map((e) => e.subCategory)
                            .filter(Boolean),
                        ),
                      ];
                      return (
                        <View key={sheet.name}>
                          <TouchableOpacity
                            onPress={() => {
                              scrollTo(sheet.name);
                              setTocOpen(false);
                            }}
                            style={styles.tocItem}
                          >
                            <Text
                              style={[styles.tocText, { color: C.tocText }]}
                            >
                              {sheet.name}
                            </Text>
                          </TouchableOpacity>
                          {subCategories.map((sub) => (
                            <TouchableOpacity
                              key={sub}
                              onPress={() => {
                                scrollTo(`${sheet.name}::${sub}`);
                                setTocOpen(false);
                              }}
                              style={styles.tocSubItem}
                            >
                              <Text style={styles.tocSubText}>{sub}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            <ScrollView ref={scrollRef} style={styles.list}>
              {sheets.map((sheet) => (
                <SheetSection
                  key={sheet.name}
                  sheet={sheet}
                  selected={selected}
                  toggle={toggle}
                  accessToken={accessToken}
                  dark={dark}
                  onRatingChange={(sheetRow, newRating) =>
                    updateRating(sheet.name, sheetRow, newRating)
                  }
                  onSheetLayout={(y) => {
                    sheetOffsets.current[sheet.name] = y;
                  }}
                  onGroupLayout={(key, y) => {
                    groupOffsets.current[key] = y;
                  }}
                />
              ))}
            </ScrollView>
          </View>

          {/* TOC sidebar — wide screens only */}
          {!isSmall && sheets.length > 0 && (
            <ScrollView style={styles.toc} showsVerticalScrollIndicator={false}>
              <Text style={[styles.tocTitle, { color: C.textFaint }]}>
                Contents
              </Text>
              {sheets.map((sheet) => {
                const subCategories = [
                  ...new Set(
                    sheet.entries.map((e) => e.subCategory).filter(Boolean),
                  ),
                ];
                return (
                  <View key={sheet.name}>
                    <TouchableOpacity
                      onPress={() => scrollTo(sheet.name)}
                      style={styles.tocItem}
                    >
                      <Text style={[styles.tocText, { color: C.tocText }]}>
                        {sheet.name}
                      </Text>
                    </TouchableOpacity>
                    {subCategories.map((sub) => (
                      <TouchableOpacity
                        key={sub}
                        onPress={() => scrollTo(`${sheet.name}::${sub}`)}
                        style={styles.tocSubItem}
                      >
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
        <View style={[styles.page, { justifyContent: "center" }]}>
          <View style={[styles.main, { maxWidth: 680 }]}>
            <PracticeTab dark={dark} accessToken={accessToken} />
          </View>
        </View>
      )}
    </View>
  );
}

function Checkbox({ checked, dark }) {
  const C = getColors(dark);
  return (
    <View
      style={[
        styles.checkbox,
        { borderColor: C.checkboxBorder },
        checked && styles.checkboxChecked,
      ]}
    >
      {checked && <Text style={styles.checkmark}>✓</Text>}
    </View>
  );
}

function RatingPicker({ current, onSelect, onClose, dark }) {
  const C = getColors(dark);
  return (
    <View style={styles.ratingPicker}>
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity
          key={n}
          style={[
            styles.ratingPickerBtn,
            { backgroundColor: RATING_COLORS[n] },
            current === n && styles.ratingPickerBtnActive,
          ]}
          onPress={() => {
            onSelect(n);
            onClose();
          }}
        >
          <Text style={styles.ratingPickerBtnText}>{n}</Text>
        </TouchableOpacity>
      ))}
      <TouchableOpacity
        style={[styles.ratingPickerClear, { backgroundColor: C.ratingClearBg }]}
        onPress={() => {
          onSelect(null);
          onClose();
        }}
      >
        <Text
          style={[styles.ratingPickerClearText, { color: C.ratingClearText }]}
        >
          ×
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function SheetSection({
  sheet,
  selected,
  toggle,
  accessToken,
  dark,
  onRatingChange,
  onSheetLayout,
  onGroupLayout,
}) {
  const C = getColors(dark);
  const [openPickerKey, setOpenPickerKey] = useState(null);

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
    <View
      style={styles.sheetSection}
      onLayout={(e) => onSheetLayout(e.nativeEvent.layout.y)}
    >
      <Text style={[styles.categoryTitle, { color: C.text }]}>
        {sheet.name}
      </Text>
      <View
        style={[styles.row, styles.colHeader, { borderBottomColor: C.border }]}
      >
        <View style={{ width: 20 }} />
        <Text style={[styles.colHeaderRating, { color: C.textFaint }]}>#</Text>
        <View style={styles.rowSelectable}>
          <Text style={[styles.colHeaderWord, { color: C.textFaint }]}>Word</Text>
          <Text style={[styles.colHeaderTranslation, { color: C.textFaint }]}>
            Translation
          </Text>
        </View>
      </View>
      {groups.map((group, i) => {
        const rows = group.entries.map((entry, j) => {
          const idx = globalIndex++;
          const key = `${sheet.name}-${idx}`;
          const pickerOpen = openPickerKey === key;
          return (
            <View key={j}>
              <View
                style={[
                  styles.row,
                  { borderBottomColor: C.borderLight },
                  selected.has(key) && { backgroundColor: C.rowSelected },
                ]}
              >
                <TouchableOpacity onPress={() => toggle(key)} activeOpacity={0.7}>
                  <Checkbox checked={selected.has(key)} dark={dark} />
                </TouchableOpacity>
                {entry.rating != null ? (
                  accessToken ? (
                    <TouchableOpacity
                      style={[
                        styles.rating,
                        { backgroundColor: RATING_COLORS[entry.rating] ?? "#999" },
                      ]}
                      onPress={() => setOpenPickerKey(pickerOpen ? null : key)}
                    >
                      <Text style={styles.ratingText}>{entry.rating}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text
                      style={[
                        styles.rating,
                        { backgroundColor: RATING_COLORS[entry.rating] ?? "#999" },
                      ]}
                    >
                      {entry.rating}
                    </Text>
                  )
                ) : accessToken ? (
                  <TouchableOpacity
                    style={[styles.ratingEmpty, { borderColor: C.ratingEmptyBorder }]}
                    onPress={() => setOpenPickerKey(pickerOpen ? null : key)}
                  >
                    <Text style={[styles.ratingEmptyText, { color: C.ratingEmptyText }]}>
                      +
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ width: 24 }} />
                )}
                <TouchableOpacity
                  style={styles.rowSelectable}
                  onPress={() => toggle(key)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.word, { color: C.text }]}>
                    {entry.word}
                  </Text>
                  {entry.translation ? (
                    <Text style={[styles.translation, { color: C.textMuted }]}>
                      {entry.translation}
                    </Text>
                  ) : (
                    <View style={{ flex: 1 }} />
                  )}
                </TouchableOpacity>
              </View>
              {pickerOpen && (
                <RatingPicker
                  current={entry.rating}
                  onSelect={(newRating) =>
                    onRatingChange(entry.sheetRow, newRating)
                  }
                  onClose={() => setOpenPickerKey(null)}
                  dark={dark}
                />
              )}
            </View>
          );
        });

        return (
          <View
            key={i}
            onLayout={
              group.subCategory
                ? (e) =>
                    onGroupLayout(
                      `${sheet.name}::${group.subCategory}`,
                      e.nativeEvent.layout.y,
                    )
                : undefined
            }
          >
            {group.subCategory && (
              <Text style={styles.subCategoryTitle}>{group.subCategory}</Text>
            )}
            {rows}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 60, alignItems: "center" },
  // Tabs
  tabs: {
    flexDirection: "row",
    width: "100%",
    maxWidth: 860,
    paddingHorizontal: 16,
    marginBottom: 16,
    alignItems: "center",
  },
  tabsCenter: { flexDirection: "row", gap: 4 },
  tab: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 8 },
  tabSmall: { paddingHorizontal: 12 },
  tabActive: { backgroundColor: "#4285f4" },
  tabText: { fontSize: 14, fontWeight: "600" },
  tabTextActive: { color: "#fff" },
  // Layout
  page: {
    width: "100%",
    maxWidth: 860,
    flex: 1,
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 24,
  },
  main: { flex: 1 },
  header: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  btn: {
    backgroundColor: "#34a853",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  btnInvisible: { opacity: 0, pointerEvents: "none" },
  btnGreen: { backgroundColor: "#34a853" },
  btnBlue: { backgroundColor: "#4285f4" },
  btnChatGPT: { backgroundColor: "#10a37f" },
  btnClear: { backgroundColor: "#888" },
  btnSignIn: { backgroundColor: "#4285f4" },
  signedIn: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8 },
  signedInText: { color: "#10a37f", fontWeight: "600", fontSize: 13 },
  toast: {
    fontSize: 13,
    color: "#10a37f",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  toastError: {},
  btnText: { color: "#fff", fontWeight: "600" },
  list: { flex: 1 },
  sheetSection: { marginBottom: 24 },
  categoryTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6,
    borderBottomWidth: 2,
    borderBottomColor: "#4285f4",
    paddingBottom: 4,
  },
  colHeader: { borderBottomWidth: 1, paddingVertical: 4, marginBottom: 2 },
  colHeaderRating: {
    width: 24,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
    flexShrink: 0,
  },
  colHeaderWord: {
    flex: 1,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  colHeaderTranslation: {
    flex: 1,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  subCategoryTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4285f4",
    marginTop: 12,
    marginBottom: 2,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  rowSelectable: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rating: {
    fontSize: 12,
    color: "#fff",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    fontWeight: "700",
    width: 24,
    textAlign: "center",
    flexShrink: 0,
  },
  ratingText: {
    fontSize: 12,
    color: "#fff",
    fontWeight: "700",
    textAlign: "center",
  },
  ratingEmpty: {
    width: 24,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  ratingEmptyText: { fontSize: 14, lineHeight: 18 },
  // Rating picker
  ratingPicker: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 52,
    alignItems: "center",
  },
  ratingPickerBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingPickerBtnActive: { borderWidth: 2, borderColor: "#1a1a1a" },
  ratingPickerBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  ratingPickerClear: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingPickerClearText: { fontWeight: "700", fontSize: 18, lineHeight: 24 },
  translation: { flex: 1, fontSize: 14, writingDirection: "ltr" },
  word: { flex: 1, fontSize: 17, writingDirection: "rtl" },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkboxChecked: { backgroundColor: "#4285f4", borderColor: "#4285f4" },
  checkmark: { color: "#fff", fontSize: 13, lineHeight: 16, fontWeight: "700" },
  // TOC sidebar
  toc: { width: 150, paddingTop: 52 },
  tocToggleBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: "flex-start",
    marginBottom: 4,
  },
  tocToggleBtnText: { fontSize: 13, fontWeight: "600" },
  tocInline: { borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 8 },
  tocTitle: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  tocItem: { paddingVertical: 4 },
  tocText: { fontSize: 13, fontWeight: "600" },
  tocSubItem: { paddingVertical: 3, paddingLeft: 10 },
  tocSubText: { fontSize: 12, color: "#4285f4" },
  // Practice tab — input screen
  practiceInput: { flex: 1, paddingTop: 8 },
  practiceLabel: { fontSize: 14, fontWeight: "600", marginBottom: 10 },
  tableInput: {
    height: 280,
    borderWidth: 1.5,
    borderRadius: 8,
    padding: 12,
    fontSize: 13,
    fontFamily: "monospace",
  },
  errorText: { color: "#e53935", fontSize: 13, marginTop: 8 },
  // Practice tab — flashcard screen
  practiceContainer: { flex: 1, paddingTop: 8 },
  practiceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  backBtn: { paddingVertical: 6, paddingHorizontal: 2 },
  backBtnText: { fontSize: 13, fontWeight: "500" },
  segmentedControl: {
    flexDirection: "row",
    borderRadius: 10,
    padding: 3,
  },
  segment: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  segmentActive: {
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { fontSize: 13, fontWeight: "600" },
  countBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    minWidth: 36,
    alignItems: "center",
  },
  countBadgeText: { fontSize: 12, fontWeight: "600" },
  card: {
    borderRadius: 20,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    minHeight: 280,
  },
  cardPromptSection: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 32,
    paddingTop: 32,
    paddingBottom: 28,
  },
  cardDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 24 },
  cardAnswerSection: { alignItems: "center", gap: 10 },
  revealArea: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 28,
  },
  cardArabic: {
    fontSize: 30,
    textAlign: "center",
    writingDirection: "rtl",
    fontWeight: "700",
    lineHeight: 44,
  },
  cardTranslit: {
    fontSize: 15,
    color: "#888",
    textAlign: "center",
    fontStyle: "italic",
    letterSpacing: 0.3,
  },
  cardHebrew: {
    fontSize: 22,
    color: "#10a37f",
    textAlign: "center",
    fontWeight: "500",
    writingDirection: "rtl",
  },
  cardEnglish: {
    fontSize: 19,
    color: "#4285f4",
    textAlign: "center",
    fontWeight: "500",
  },
  cardEnglishLarge: {
    fontSize: 26,
    textAlign: "center",
    fontWeight: "600",
    lineHeight: 36,
  },
  revealBtn: {
    paddingVertical: 13,
    paddingHorizontal: 36,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#4285f4",
  },
  revealBtnText: { color: "#4285f4", fontWeight: "600", fontSize: 15 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 20,
    gap: 10,
  },
  navBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  navBtnText: { fontSize: 18, fontWeight: "600" },
  nextBtn: {
    flex: 1,
    backgroundColor: "#4285f4",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  nextBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  keyHints: { textAlign: "center", fontSize: 11, marginTop: 12, letterSpacing: 0.3 },
  cardTextRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  speakBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(128,128,128,0.25)",
  },
  speakBtnBusy: { opacity: 0.4 },
  speakBtnText: { fontSize: 13, color: "#4285f4" },
});
