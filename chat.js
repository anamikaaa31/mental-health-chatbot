import { supabase } from "./supabaseClient.js";
import { model } from "./geminiClient.js";

const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatMessages = document.getElementById("chatMessages");
const logoutBtn = document.getElementById("logoutBtn");
const newChatBtn = document.getElementById("newChatBtn");
const chatHistory = document.getElementById("chatHistory");
const chatViewBtn = document.getElementById("chatViewBtn");
const moodTrackerBtn = document.getElementById("moodTrackerBtn");
const chatSection = document.getElementById("chatViewSection");
const moodTrackerSection = document.getElementById("moodTrackerSection");

// ==============================
// Toggle Chat / Mood Tracker
// ==============================
chatViewBtn.addEventListener("click", () => {
  chatSection.style.display = "flex";
  moodTrackerSection.style.display = "none";

  chatViewBtn.classList.add("active");
  moodTrackerBtn.classList.remove("active");
});

moodTrackerBtn.addEventListener("click", async () => {
  chatSection.style.display = "none";
  moodTrackerSection.style.display = "block";

  moodTrackerBtn.classList.add("active");
  chatViewBtn.classList.remove("active");

  await loadDailyMood();
  await loadWeeklyMoodChart();
});

// Check session
const {
  data: { session },
} = await supabase.auth.getSession();

if (!session) {
  window.location.href = "login.html";
  throw new Error("No active session");
}

const userId = session.user.id;
const userName = session.user.user_metadata?.full_name || "there";
let currentChatId = null;
let currentChatNeedsSmartTitle = false;

// ------------------------------
// Utility helpers
// ------------------------------
function cleanText(text) {
  return (text || "").replace(/\s+/g, " ").trim();
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function formatFullDate(dateInput = new Date()) {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString([], {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

function formatTimestamp(dateInput = new Date()) {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function scrollChatToBottom(smooth = true) {
  if (!chatMessages) return;

  if (smooth) {
    chatMessages.scrollTo({
      top: chatMessages.scrollHeight,
      behavior: "smooth",
    });
  } else {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

function createTimestampElement(createdAt = new Date()) {
  const timestamp = document.createElement("div");
  timestamp.style.fontSize = "11px";
  timestamp.style.marginTop = "8px";
  timestamp.style.opacity = "0.7";
  timestamp.style.textAlign = "right";
  timestamp.textContent = formatTimestamp(createdAt);
  return timestamp;
}

function containsAny(input, phrases = []) {
  return phrases.some((phrase) => input.includes(phrase));
}

// ------------------------------
// Add plain text message with timestamp
// ------------------------------
function addMessage(text, sender = "user", createdAt = new Date()) {
  if (!chatMessages) return;

  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", sender);

  const bubble = document.createElement("div");
  bubble.classList.add("bubble");

  const textEl = document.createElement("div");
  textEl.textContent = text;

  bubble.appendChild(textEl);
  bubble.appendChild(createTimestampElement(createdAt));

  messageDiv.appendChild(bubble);
  chatMessages.appendChild(messageDiv);
  scrollChatToBottom();
}

// ------------------------------
// Typing indicator
// ------------------------------
function addTypingIndicator() {
  if (!chatMessages) return null;

  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", "bot");
  messageDiv.dataset.typing = "true";

  const bubble = document.createElement("div");
  bubble.classList.add("bubble");

  const text = document.createElement("div");
  text.textContent = "COVE is thinking...";

  const dots = document.createElement("div");
  dots.textContent = "● ● ●";
  dots.style.marginTop = "8px";
  dots.style.opacity = "0.7";
  dots.style.letterSpacing = "2px";
  dots.style.animation = "pulse 1.2s infinite";

  const styleId = "cove-typing-style";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      @keyframes pulse {
        0% { opacity: 0.25; }
        50% { opacity: 1; }
        100% { opacity: 0.25; }
      }
    `;
    document.head.appendChild(style);
  }

  bubble.appendChild(text);
  bubble.appendChild(dots);
  messageDiv.appendChild(bubble);
  chatMessages.appendChild(messageDiv);
  scrollChatToBottom();

  return messageDiv;
}

function removeTypingIndicator(indicator) {
  if (indicator && indicator.parentNode) {
    indicator.parentNode.removeChild(indicator);
  }
}

// ------------------------------
// Reusable button style
// ------------------------------
function styleActionButton(button) {
  button.style.padding = "10px 14px";
  button.style.border = "none";
  button.style.borderRadius = "10px";
  button.style.cursor = "pointer";
  button.style.background = "linear-gradient(90deg, #3aa0ff, #2e68ff)";
  button.style.color = "#fff";
  button.style.fontWeight = "600";
}

// ------------------------------
// Nearby therapist search
// ------------------------------
async function openNearbyTherapistSearch() {
  if ("geolocation" in navigator) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const mapsUrl = `https://www.google.com/maps/search/therapist/@${latitude},${longitude},14z`;
        window.open(mapsUrl, "_blank");
      },
      () => {
        const city = prompt("Enter your city or area:");
        if (city && city.trim()) {
          const searchUrl = `https://www.google.com/search?q=therapist+near+${encodeURIComponent(
            city.trim()
          )}`;
          window.open(searchUrl, "_blank");
        }
      }
    );
  } else {
    const city = prompt("Enter your city or area:");
    if (city && city.trim()) {
      const searchUrl = `https://www.google.com/search?q=therapist+near+${encodeURIComponent(
        city.trim()
      )}`;
      window.open(searchUrl, "_blank");
    }
  }
}

// ------------------------------
// Structured message helpers
// ------------------------------
async function saveStructuredMessage(type, payload = {}) {
  const content = JSON.stringify({
    type,
    payload,
  });

  return await saveMessage(content, "bot");
}

function parseStructuredMessage(rawText) {
  if (!rawText || typeof rawText !== "string") return null;

  try {
    const parsed = JSON.parse(rawText);
    if (parsed && parsed.type) return parsed;
  } catch {
    return null;
  }

  return null;
}

// ------------------------------
// Therapist recommendation card
// ------------------------------
function addTherapistRecommendation(level = "medium", createdAt = new Date()) {
  if (!chatMessages) return;

  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", "bot");

  const bubble = document.createElement("div");
  bubble.classList.add("bubble");

  const title = document.createElement("div");
  title.style.fontWeight = "700";
  title.style.marginBottom = "8px";
  title.textContent =
    level === "high"
      ? "Professional support is strongly recommended."
      : "It may help to talk to a therapist.";

  const desc = document.createElement("div");
  desc.style.marginBottom = "12px";
  desc.style.lineHeight = "1.6";
  desc.textContent =
    level === "high"
      ? "Your message sounds very serious. Please consider speaking to a therapist, psychiatrist, or emergency support as soon as possible."
      : "Talking to a therapist or counsellor can give you extra support with stress, sadness, anxiety, or emotional pain.";

  const buttonWrap = document.createElement("div");
  buttonWrap.style.display = "flex";
  buttonWrap.style.flexWrap = "wrap";
  buttonWrap.style.gap = "10px";
  buttonWrap.style.marginTop = "8px";

  const nearbyBtn = document.createElement("button");
  nearbyBtn.type = "button";
  nearbyBtn.textContent = "Find Nearby Therapist";
  styleActionButton(nearbyBtn);

  const onlineBtn = document.createElement("button");
  onlineBtn.type = "button";
  onlineBtn.textContent = "Online Therapy";
  styleActionButton(onlineBtn);

  const helpBtn = document.createElement("button");
  helpBtn.type = "button";
  helpBtn.textContent = "Emergency Help";
  styleActionButton(helpBtn);

  nearbyBtn.addEventListener("click", async () => {
    await openNearbyTherapistSearch();
  });

  onlineBtn.addEventListener("click", () => {
    window.open("https://www.google.com/search?q=online+therapy+india", "_blank");
  });

  helpBtn.addEventListener("click", () => {
    alert(
      "If you are in immediate danger or may hurt yourself, please contact emergency services, a trusted person nearby, or a crisis helpline right now. In India, you can also try Tele-MANAS: 14416."
    );
  });

  buttonWrap.appendChild(nearbyBtn);
  buttonWrap.appendChild(onlineBtn);
  buttonWrap.appendChild(helpBtn);

  bubble.appendChild(title);
  bubble.appendChild(desc);
  bubble.appendChild(buttonWrap);
  bubble.appendChild(createTimestampElement(createdAt));

  messageDiv.appendChild(bubble);
  chatMessages.appendChild(messageDiv);
  scrollChatToBottom();
}

// ------------------------------
// Mood-lift helpers
// ------------------------------
function getLightJoke(category = "general") {
  const jokes = {
    exam: [
      "A tiny smile for you: exams act very serious, but one chapter at a time can make them much less scary 😄",
      "Small joke break: your notes may look scary now, but they are just paper trying to feel important 🙂",
    ],
    job: [
      "A little smile for this moment: jobs sometimes move like slow Wi-Fi, but that does not mean nothing is loading 😄",
      "Tiny joke for you: your future job may just be taking the long route to find you 🙂",
    ],
    lonely: [
      "A soft little joke: even your pillow listens to all your late-night thoughts without interrupting 😄",
      "Tiny smile line: some days feel empty, but even tea can become a loyal teammate 🙂",
    ],
    overthinking: [
      "Small joke break: your brain opened too many tabs again and now even it cannot find the original problem 😄",
      "Tiny smile line: overthinking is like arguing with yourself and still getting tired 🙂",
    ],
    anxiety: [
      "A little mood-lifter: anxiety loves acting like a loud alarm, even when the toast is only slightly burnt 😄",
      "Tiny joke: sometimes the mind presses the panic button before asking what is actually happening 🙂",
    ],
    sad: [
      "A soft joke for you: even bad days get tired eventually and have to leave 😄",
      "Tiny smile line: clouds do not stay in one place forever, and neither do feelings 🙂",
    ],
    relationship: [
      "A little joke break: relationships can confuse people more than maths sometimes, and that is saying a lot 😄",
      "Tiny smile line: hearts can be dramatic, but they also heal slowly and quietly 🙂",
    ],
    family: [
      "A soft joke: family talks sometimes need subtitles, tea, and a deep breath 😄",
      "Tiny smile line: every family has at least one moment that feels like a full TV episode 🙂",
    ],
    general: [
      "A small smile for this moment: if your mind is doing too much today, maybe it needs a tea break too 😄",
      "Tiny joke break: life can be messy, but at least breathing is still free 🙂",
    ],
  };

  const list = jokes[category] || jokes.general;
  return list[Math.floor(Math.random() * list.length)];
}

function getResourceLinks(category = "general") {
  const resources = {
    exam: {
      music: "https://www.youtube.com/results?search_query=calming+study+music",
      funny: "https://www.youtube.com/results?search_query=funny+clean+short+videos",
    },
    job: {
      music: "https://www.youtube.com/results?search_query=stress+relief+calming+music",
      funny: "https://www.youtube.com/results?search_query=feel+good+funny+videos",
    },
    lonely: {
      music: "https://www.youtube.com/results?search_query=calming+music+for+loneliness",
      funny: "https://www.youtube.com/results?search_query=wholesome+funny+videos",
    },
    overthinking: {
      music: "https://www.youtube.com/results?search_query=calming+music+for+overthinking",
      funny: "https://www.youtube.com/results?search_query=light+funny+videos+clean",
    },
    anxiety: {
      music: "https://www.youtube.com/results?search_query=anxiety+relief+music",
      funny: "https://www.youtube.com/results?search_query=comfort+funny+videos+clean",
    },
    sad: {
      music: "https://www.youtube.com/results?search_query=calming+music+for+sadness",
      funny: "https://www.youtube.com/results?search_query=feel+good+funny+videos",
    },
    relationship: {
      music: "https://www.youtube.com/results?search_query=healing+calm+music",
      funny: "https://www.youtube.com/results?search_query=light+hearted+funny+videos",
    },
    family: {
      music: "https://www.youtube.com/results?search_query=peaceful+relaxing+music",
      funny: "https://www.youtube.com/results?search_query=clean+funny+videos",
    },
    general: {
      music: "https://www.youtube.com/results?search_query=calming+relaxing+music",
      funny: "https://www.youtube.com/results?search_query=funny+clean+videos",
    },
  };

  return resources[category] || resources.general;
}

function addMoodLiftCard(category = "general", createdAt = new Date()) {
  if (!chatMessages) return;

  const joke = getLightJoke(category);
  const links = getResourceLinks(category);

  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", "bot");

  const bubble = document.createElement("div");
  bubble.classList.add("bubble");

  const title = document.createElement("div");
  title.style.fontWeight = "700";
  title.style.marginBottom = "8px";
  title.textContent = "Here is a little mood-lifter for you 💙";

  const jokeText = document.createElement("div");
  jokeText.style.marginBottom = "12px";
  jokeText.style.lineHeight = "1.6";
  jokeText.textContent = joke;

  const linkWrap = document.createElement("div");
  linkWrap.style.display = "flex";
  linkWrap.style.flexWrap = "wrap";
  linkWrap.style.gap = "10px";

  const musicBtn = document.createElement("button");
  musicBtn.type = "button";
  musicBtn.textContent = "Calming Music";
  styleActionButton(musicBtn);

  const funnyBtn = document.createElement("button");
  funnyBtn.type = "button";
  funnyBtn.textContent = "Funny Video";
  styleActionButton(funnyBtn);

  musicBtn.addEventListener("click", () => {
    window.open(links.music, "_blank");
  });

  funnyBtn.addEventListener("click", () => {
    window.open(links.funny, "_blank");
  });

  linkWrap.appendChild(musicBtn);
  linkWrap.appendChild(funnyBtn);

  bubble.appendChild(title);
  bubble.appendChild(jokeText);
  bubble.appendChild(linkWrap);
  bubble.appendChild(createTimestampElement(createdAt));

  messageDiv.appendChild(bubble);
  chatMessages.appendChild(messageDiv);
  scrollChatToBottom();
}

function addBreathingExerciseCard(category = "general", createdAt = new Date()) {
  if (!chatMessages) return;

  const tips = {
    exam:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, stretch your shoulders a little, drink some water, and study only one small topic at a time. Short notes and small breaks can help a lot.",
    job:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, take a short walk or stretch for a few minutes, then focus on one small step like checking your CV, improving one skill, or applying to a few jobs in your domain.",
    lonely:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, sit in fresh air for a little while, drink water, stretch your body, and if you can, message one trusted person. One small connection can matter a lot.",
    overthinking:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, look around and name 5 things you can see, 4 things you can touch, and 3 things you can hear. You can also write your thoughts down and do a little stretching.",
    anxiety:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, place your feet on the floor, notice the chair under you, stretch your shoulders, and focus on just one small next step instead of everything at once.",
    sad:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, do one small caring thing like drinking water, washing your face, stretching a little, sitting in fresh air, or listening to calm music.",
    relationship:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, drink some water, sit in a calm place, stretch a little, and write down what you are feeling before reacting quickly.",
    family:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, sit in a quiet place, drink water, stretch a little, and focus on one small thing that helps you feel calmer and safer.",
    general:
      "Now try this slowly: breathe in for 4 seconds, hold for 4 seconds, and breathe out for 6 seconds. Repeat this 4 or 5 times. After that, drink water, stretch your body a little, sit in fresh air if you can, or write down what is hurting you most. One small step is enough for now.",
  };

  const messageDiv = document.createElement("div");
  messageDiv.classList.add("message", "bot");

  const bubble = document.createElement("div");
  bubble.classList.add("bubble");

  const title = document.createElement("div");
  title.style.fontWeight = "700";
  title.style.marginBottom = "8px";
  title.textContent = "Try these breathing and small exercise steps";

  const body = document.createElement("div");
  body.style.lineHeight = "1.6";
  body.textContent = tips[category] || tips.general;

  bubble.appendChild(title);
  bubble.appendChild(body);
  bubble.appendChild(createTimestampElement(createdAt));

  messageDiv.appendChild(bubble);
  chatMessages.appendChild(messageDiv);
  scrollChatToBottom();
}

// ------------------------------
// Welcome message
// ------------------------------
 function getTimeGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function showWelcomeMessage() {
  if (!chatMessages) return;

  const timeGreeting = getTimeGreeting();

  const greetings = [
    `${timeGreeting}, ${userName} 💙 I'm COVE. I'm here to listen. How are you feeling today?`,
    `${timeGreeting}, ${userName} 🙂 I'm here with you. What's been on your mind today?`,
    `${timeGreeting}, ${userName} 💙 You can talk to me about anything. How has your day been so far?`,
    `Hey ${userName} 💙 ${timeGreeting.toLowerCase()}. I'm here to chat with you. What's on your mind?`
  ];

  const randomGreeting =
    greetings[Math.floor(Math.random() * greetings.length)];

  chatMessages.innerHTML = "";
  addMessage(randomGreeting, "bot");
}

// ------------------------------
// Create new chat
// ------------------------------
async function createNewChat(firstMessage = "New Chat") {
  const title = firstMessage.trim().slice(0, 60) || "New Chat";

  const { data, error } = await supabase
    .from("chats")
    .insert([
      {
        user_id: userId,
        title: title,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error("Create chat error:", error);
    return null;
  }

  currentChatId = data.id;
  currentChatNeedsSmartTitle = true;
  return data.id;
}

// ------------------------------
// Save message
// ------------------------------
async function saveMessage(text, sender) {
  if (!currentChatId) {
  console.log("No chat found → creating new chat...");

  const newId = await createNewChat(text);

  if (!newId) {
    console.error("Failed to create chat");
    return null;
  }

  await loadChatList();
  highlightActiveChat();
}
  const { data, error } = await supabase
    .from("chat_messages")
    .insert([
      {
        user_id: userId,
        chat_id: currentChatId,
        message: text,
        sender: sender,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error("Save message error:", error);
    return null;
  }

  return data;
}

// ------------------------------
// Smart chat title
// ------------------------------

async function generateSmartChatTitle(userText, category = "general") {
  const fallback = cleanText(userText).slice(0, 50) || "New Chat";

  const prompt = `
You create short chat titles for a mental health support chat.

Rules:
- Return only plain text
- Maximum 8 words
- No quotes
- No emojis
- Make it natural
- Make it specific and meaningful
- Use the user's main feeling or problem

Good examples:
- Feeling sad today
- I am feeling alone
- I want to cry
- Stress about exams
- Family problems hurting me

User message: "${userText}"
Detected category: "${category}"

Return one short title only.
`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    let title = cleanText(response.text());

    title = title.replace(/^["'\\-–—\\s]+|["'\\-–—\\s]+$/g, "");
    if (!title) return fallback;

    const words = title.split(/\s+/).slice(0, 8);
    title = words.join(" ").trim();

    return title || fallback;
  } catch (error) {
    console.error("Smart title generation error:", error);
    return fallback;
  }
}

async function updateChatTitleIfNeeded(userText, category = "general") {
  if (!currentChatId || !currentChatNeedsSmartTitle) return;

  const { data, error: messagesError } = await supabase
    .from("chat_messages")
    .select("message, sender")
    .eq("chat_id", currentChatId)
    .order("created_at", { ascending: true });

  if (messagesError) {
    console.error("Fetch messages for title error:", messagesError);
    return;
  }

  const userMessages = (data || [])
    .filter((msg) => msg.sender === "user")
    .map((msg) => cleanText(msg.message))
    .filter(Boolean);

  const titleSource = userMessages.slice(0, 2).join(". ") || userText;

  const smartTitle = await generateSmartChatTitle(titleSource, category);

  const { error } = await supabase
    .from("chats")
    .update({ title: smartTitle })
    .eq("id", currentChatId)
    .eq("user_id", userId);

  if (error) {
    console.error("Update chat title error:", error);
    return;
  }

  if (userMessages.length >= 2) {
    currentChatNeedsSmartTitle = false;
  }

  await loadChatList();
  highlightActiveChat();
}

// ------------------------------
// Emotion tracking
// ------------------------------
function getEmotionStorageKey() {
  return `cove_emotion_history_${userId}`;
}

function getEmotionHistory() {
  try {
    const raw = localStorage.getItem(getEmotionStorageKey());
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveEmotionHistory(history) {
  try {
    localStorage.setItem(getEmotionStorageKey(), JSON.stringify(history));
  } catch (error) {
    console.error("Emotion history save error:", error);
  }
}

function trackUserEmotion(userText, category, riskLevel) {
  const history = getEmotionHistory();

  history.push({
    text: cleanText(userText).slice(0, 200),
    category,
    riskLevel,
    createdAt: new Date().toISOString(),
  });

  const trimmedHistory = history.slice(-50);
  saveEmotionHistory(trimmedHistory);
}

// ------------------------------
// Load chat list
// ------------------------------
async function loadChatList() {
  if (!chatHistory) return;

  const { data, error } = await supabase
    .from("chats")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Load chat list error:", error);
    return;
  }

  chatHistory.innerHTML = "";

  if (!data || data.length === 0) return;

  data.forEach((chat) => {
    const li = document.createElement("li");
    li.innerHTML = `
  <div class="chat-title">${chat.title || "Untitled Chat"}</div>
  <div class="chat-date">${formatFullDate(chat.created_at)}</div>
` ;
    li.dataset.chatId = String(chat.id);

    if (String(chat.id) === String(currentChatId)) {
      li.classList.add("active");
    }

    li.addEventListener("click", async () => {
      await openChat(chat.id);
    });

    chatHistory.appendChild(li);
  });

  chatHistory.scrollTop = 0;
}
async function loadDailyMood() {
  const dailyMoodCard = document.getElementById("dailyMoodCard");
  if (!dailyMoodCard) return;

  const today = new Date();
  const startOfDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const { data, error } = await supabase
    .from("mood_logs")
    .select("mood_label, mood_score, created_at")
    .eq("user_id", userId)
    .gte("created_at", startOfDay.toISOString())
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    console.error("Daily mood load error:", error);
    dailyMoodCard.textContent = "Today's Mood: Could not load";
    return;
  }

  if (!data || data.length === 0) {
    dailyMoodCard.textContent = "Today's Mood: No mood logged yet";
    return;
  }

  dailyMoodCard.textContent = `Today's Mood: ${data[0].mood_label}`;
}

// ------------------------------
// Highlight active chat
// ------------------------------
function highlightActiveChat() {
  if (!chatHistory) return;

  const items = chatHistory.querySelectorAll("li");

  items.forEach((item) => {
    if (String(item.dataset.chatId) === String(currentChatId)) {
      item.classList.add("active");
    } else {
      item.classList.remove("active");
    }
  });
}

// ------------------------------
// Render saved messages
// ------------------------------
function renderSavedMessage(msg) {
  const structured = parseStructuredMessage(msg.message);

  if (!structured) {
    addMessage(msg.message, msg.sender, msg.created_at || new Date());
    return;
  }

  const { type, payload } = structured;

  if (type === "mood_card") {
    addMoodLiftCard(payload.category || "general", msg.created_at || new Date());
    return;
  }

  if (type === "breathing_card") {
    addBreathingExerciseCard(payload.category || "general", msg.created_at || new Date());
    return;
  }

  if (type === "therapist_card") {
    addTherapistRecommendation(payload.level || "medium", msg.created_at || new Date());
    return;
  }

  addMessage(msg.message, msg.sender, msg.created_at || new Date());
}

// ------------------------------
// Open chat
// ------------------------------
async function openChat(chatId) {
  currentChatId = chatId;
  currentChatNeedsSmartTitle = false;

  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Open chat error:", error);
    return;
  }

  if (chatMessages) {
    chatMessages.innerHTML = "";
  }

  if (!data || data.length === 0) {
  showWelcomeMessage();
}
  else {
    data.forEach((msg) => {
      renderSavedMessage(msg);
    });
  }

  highlightActiveChat();
}

// ------------------------------
// Validation
// ------------------------------
function validateMentalHealthInput(text) {
  const input = text.trim();

  if (!input) {
    return {
      valid: false,
      message: "Please share what is bothering you.",
    };
  }

  if (/^[^a-zA-Z0-9]+$/.test(input)) {
    return {
      valid: false,
      message: "Please type a clear message, not only symbols.",
    };
  }

  if (input.length < 2) {
    return {
      valid: false,
      message: "Please explain a little more.",
    };
  }

  if (/^(.)\1{4,}$/.test(input)) {
    return {
      valid: false,
      message: "Please type a meaningful message.",
    };
  }

  return { valid: true };
}

// ------------------------------
// Crisis detection
// ------------------------------
function isCrisisMessage(text) {
  const input = text.toLowerCase();

  const crisisKeywords = [
    "suicide",
    "kill myself",
    "want to die",
    "i want to die",
    "end my life",
    "i want to end my life",
    "hurt myself",
    "self harm",
    "self-harm",
    "not safe",
    "i want to disappear forever",
    "i don't want to live",
    "i dont want to live",
    "i do not want to live",
    "i feel unsafe",
    "i want die",
    "want die",
    "i feel like dying",
    "i want to disappear",
    "i want everything to end",
    "i cannot do this anymore",
    "i can't do this anymore",
    "i am done with life",
    "i'm done with life",
    "life feels pointless",
    "i don't see a reason to live",
    "i dont see a reason to live",
    "jeene ka mann nahi",
    "ab jeene ka mann nahi karta",
    "zindagi se thak gaya",
    "zindagi se thak gayi",
  ];

  return containsAny(input, crisisKeywords);
}

// ------------------------------
// Mental-health detection
// ------------------------------
function isMentalHealthRelated(text) {
  const input = text.toLowerCase();

  const mentalHealthKeywords = [
    // family conflict
"mother",
"father",
"parents",
"fight",
"argument",
"family issue",
"family problem",
"fight with mother",
"fight with father",
"fight with parents",
"ghar ki problem",
"ghar ka pressure",

// love / relationship
"boyfriend",
"girlfriend",
"partner",
"ex",
"breakup",
"break up",
"relationship problem",
"love problem",
"heartbroken",
"love failure",
"rejected in love",
"miss my ex",

// friendship
"friendship",
"friend problem",
"friendship problem",
"friend ignored me",
"friend left me",
"friend betrayed me",
"no friends",

// study
"study pressure",
"exam pressure",
"assignment pressure",
"marks pressure",
"result stress",
"teacher problem",
"teacher scolded",
"teacher shouted",

// job / career
"job problem",
"career problem",
"future problem",
"work pressure",
"office stress",
"boss problem",
"interview stress",
"not getting a job",

// general life
"life problem",
"too many problems",
"everything is going wrong",
"nothing is going right",
"my whole life is messed up",

// self-worth
"self hate",
"hate myself",
"not good enough",
"worthless",
"useless",
"failure",
"burden",

// sleep / overthinking
"sleep problem",
"cant sleep",
"can't sleep",
"cannot sleep",
"insomnia",
"overthink",
"overthinking",
"mind won't stop",
"thoughts won't stop",
    "stress",
    "stressed",
    "pressure",
    "anxiety",
    "anxious",
    "depression",
    "depressed",
    "sad",
    "sadness",
    "lonely",
    "loneliness",
    "panic",
    "overthinking",
    "overwhelmed",
    "burnout",
    "tired",
    "exhausted",
    "fear",
    "worried",
    "worry",
    "motivation",
    "demotivated",
    "empty",
    "alone",
    "focus",
    "sleep",
    "insomnia",
    "hopeless",
    "mental health",
    "emotion",
    "emotional",
    "mood",
    "self care",
    "self-care",
    "cry",
    "crying",
    "upset",
    "disturbed",
    "hurt",
    "burden",
    "low",
    "numb",
    "broken",
    "worthless",
    "useless",
    "failure",
    "failed",
    "unloved",
    "heartbroken",
    "restless",
    "unsafe",
    "shaky",
    "uneasy",
    "drained",
    "guilty",
    "ashamed",
    "rejected",
    "invisible",
    "abandoned",
    "unwanted",
    "exam",
    "exams",
    "study",
    "studies",
    "college",
    "university",
    "job",
    "career",
    "future",
    "work",
    "family",
    "relationship",
    "friends",
    "life pressure",
    "subject",
    "maths",
    "math",
    "science",
    "marks",
    "score",
    "teacher",
    "scolded",
    "shouted",
    "ignored",
    "no one loves me",
    "my parents hate me",
    "nothing feels good",
    "nothing feels right",
    "i am not okay",
    "i'm not okay",
    "i dont feel okay",
    "i don't feel okay",
    "my heart feels heavy",
    "my chest feels heavy",
    "my mind is racing",
    "my thoughts won't stop",
    "i can't stop thinking",
    "i cannot stop thinking",
    "i feel like crying",
    "i want to cry",
    "i cried today",
    "i feel like giving up",
    "i feel like nothing matters",
    "life feels pointless",
    "i feel disconnected",
    "i hate myself",
    "i am a burden",
    "i feel like a burden",
    "i am not good enough",
    "i feel like a failure",
    "udaas",
    "ghabrahat",
    "akela",
    "akeli",
    "toot gaya",
    "toot gayi",
    "bhaari",
    "mann nahi lag raha",
    "bekaar",
    "jeene ka mann nahi",
    "zindagi se thak gaya",
    "zindagi se thak gayi",
    "neend nahi aati",
    "kuch accha nahi lag raha",
    "bahut bura lag raha hai",
    "dil heavy lag raha hai",
    "dimag shant nahi ho raha",
    "future ko lekar tension hai",
    "career ko lekar tension hai",
    "exam ki wajah se stress hai",
    "padhai ki wajah se stress hai",
    "ghar pe bahut stress hai",
  ];

  return containsAny(input, mentalHealthKeywords);
}

// ------------------------------
// Personal concern detection
// ------------------------------
function looksLikePersonalConcern(text) {
  const input = text.toLowerCase();

  const patterns = [
    // family
"my mother",
"my father",
"my parents",
"i fought with",
"i had fight with",
"fight with my mother",
"fight with my father",
"argument with my mother",
"argument with my father",
"family issue",
"family problem",
"ghar ki problem",
"ghar pe problem",

// love / relationship
"my boyfriend",
"my girlfriend",
"my partner",
"my ex",
"breakup",
"break up",
"relationship problem",
"love problem",
"he left me",
"she left me",
"i miss my ex",
"i miss him",
"i miss her",
"heartbroken",
"love failure",
"rejected in love",

// friendship
"my friend",
"my friends",
"friend problem",
"friendship problem",
"fight with my friend",
"argument with my friend",
"my friend ignored me",
"my friend left me",
"no friends",
"friend betrayed me",

// study
"my studies",
"my study",
"my exams",
"my exam",
"my result",
"my marks",
"my score",
"study pressure",
"exam pressure",
"assignment pressure",
"teacher scolded me",
"teacher shouted at me",
"college pressure",
"university pressure",

// career / work
"my job",
"my career",
"my future",
"my work",
"work pressure",
"boss problem",
"office stress",
"interview stress",
"not getting a job",

// general life
"my life",
"my problems",
"my situation",
"everything is going wrong",
"nothing is going right",
"too many problems",

// self-worth
"i hate myself",
"i am not good enough",
"i feel useless",
"i feel worthless",
"i feel like a failure",
"i am a burden",

// loneliness
"i feel alone",
"i feel lonely",
"i have no one",
"no one understands me",
"no one cares about me",

// overthinking / sleep
"i overthink",
"my mind won't stop",
"my thoughts won't stop",
"i can't sleep",
"i cannot sleep",
"sleep problem",
    "i feel",
    "i am feeling",
    "i'm feeling",
    "i feel like",
    "i am stressed",
    "i'm stressed",
    "i am sad",
    "i'm sad",
    "i am anxious",
    "i'm anxious",
    "i am worried",
    "i'm worried",
    "i am overwhelmed",
    "i'm overwhelmed",
    "i am tired",
    "i'm tired",
    "i feel alone",
    "i can't focus",
    "i cannot focus",
    "i am struggling",
    "i'm struggling",
    "because of",
    "due to",
    "about my",
    "my studies",
    "my exams",
    "my career",
    "my future",
    "my family",
    "my relationship",
    "my life",
    "my job",
    "my work",
    "my teacher",
    "teacher scolded me",
    "my parents hate me",
    "mujhe",
    "main",
    "mai",
    "mera",
    "meri",
  ];

  return containsAny(input, patterns);
}

// ------------------------------
// Risk level
// ------------------------------
function getRiskLevel(text) {
  const input = text.toLowerCase().trim();

  const highRiskKeywords = [
    "suicide",
    "kill myself",
    "want to die",
    "i want to die",
    "end my life",
    "i want to end my life",
    "hurt myself",
    "self harm",
    "self-harm",
    "i don't want to live",
    "i dont want to live",
    "i do not want to live",
    "i feel unsafe",
    "not safe",
    "i want die",
    "want die",
    "i want to disappear forever",
    "i feel like dying",
    "i want to disappear",
    "i want everything to end",
    "i cannot do this anymore",
    "i can't do this anymore",
    "i am done with life",
    "i'm done with life",
    "life feels pointless",
    "i don't see a reason to live",
    "i dont see a reason to live",
    "jeene ka mann nahi",
    "ab jeene ka mann nahi karta",
    "zindagi se thak gaya",
    "zindagi se thak gayi",
  ];

  const mediumRiskKeywords = [
    "hopeless",
    "panic attack",
    "severe anxiety",
    "severe depression",
    "cry every day",
    "crying every day",
    "can't sleep",
    "cannot sleep",
    "burnout",
    "overwhelmed",
    "depressed for days",
    "not okay",
    "very stressed",
    "very anxious",
    "i feel broken",
    "i feel empty",
    "i am exhausted",
    "i'm exhausted",
    "depressed",
    "i am depressed",
    "i'm depressed",
    "i feel depressed",
    "empty",
    "alone",
    "i feel alone",
    "lonely",
    "i feel lonely",
    "no one loves me",
    "my parents hate me",
    "i hate myself",
    "i feel worthless",
    "i am worthless",
    "i'm worthless",
    "i feel useless",
    "i am useless",
    "i'm useless",
    "i feel like a burden",
    "i am a burden",
    "i'm a burden",
    "i am not good enough",
    "i'm not good enough",
    "i feel like a failure",
    "i am a failure",
    "i'm a failure",
    "i feel like nothing matters",
    "nothing makes me happy",
    "i feel disconnected from everyone",
    "i feel mentally exhausted",
    "i feel emotionally drained",
    "andar se toot gaya hu",
    "andar se toot gayi hu",
    "main depressed hu",
    "mai depressed hu",
    "mujhe depressed feel ho raha hai",
    "bahut akela feel ho raha hai",
    "mujhe koi nahi samajhta",
    "mujhe koi pyaar nahi karta",
    "main bekaar hu",
    "mai bekaar hu",
    "main failure hu",
    "mai failure hu",
  ];

  if (containsAny(input, highRiskKeywords)) return "high";
  if (containsAny(input, mediumRiskKeywords)) return "medium";
  return "low";
}

// ------------------------------
// Detect concern category
// ------------------------------
function detectConcernType(text) {
  const input = text.toLowerCase();

  if (
  containsAny(input, [
    "boyfriend",
    "girlfriend",
    "partner",
    "ex",
    "breakup",
    "break up",
    "relationship problem",
    "love problem",
    "heartbroken",
    "love failure",
    "miss my ex",
    "rejected in love",
  ])
) {
  return "relationship";
}

if (
  containsAny(input, [
    "friend",
    "friends",
    "friendship",
    "friend problem",
    "friendship problem",
    "fight with my friend",
    "argument with my friend",
    "friend ignored me",
    "friend left me",
    "friend betrayed me",
    "no friends",
  ])
) {
  return "friendship";
}

if (
  containsAny(input, [
    "life problem",
    "general life problem",
    "everything is going wrong",
    "nothing is going right",
    "too many problems",
    "my whole life",
    "my situation",
    "my problems",
  ])
) {
  return "general";
}

if (
  containsAny(input, [
    "worthless",
    "useless",
    "failure",
    "burden",
    "not good enough",
    "hate myself",
    "self hate",
  ])
) {
  return "self_worth";
}

  if (
    containsAny(input, [
      "exam",
      "study",
      "studies",
      "college",
      "university",
      "subject",
      "maths",
      "math",
      "science",
      "marks",
      "score",
      "teacher",
      "teacher scolded",
      "teacher shouted",
      "padhai",
      "exam ki wajah",
      "studies are stressing me",
    ])
  ) {
    return "exam";
  }

  if (
    containsAny(input, [
      "job",
      "career",
      "work",
      "interview",
      "future",
      "not getting a job",
      "career pressure",
      "future ko lekar tension",
    ])
  ) {
    return "job";
  }

  if (
    containsAny(input, [
      "alone",
      "lonely",
      "no one",
      "nobody",
      "akela",
      "akeli",
      "isolated",
      "left out",
      "ignored",
    ])
  ) {
    return "lonely";
  }

  if (
    containsAny(input, [
      "overthinking",
      "overthink",
      "thoughts",
      "mind is racing",
      "can't stop thinking",
      "cannot stop thinking",
      "dimag shant nahi ho raha",
    ])
  ) {
    return "overthinking";
  }

  if (
    containsAny(input, [
      "sleep",
      "insomnia",
      "can't sleep",
      "cannot sleep",
      "neend nahi",
      "raat ko neend",
    ])
  ) {
    return "sleep";
  }

  if (
    containsAny(input, [
      "relationship",
      "breakup",
      "partner",
      "love",
      "heartbroken",
      "miss my ex",
      "rejected",
    ])
  ) {
    return "relationship";
  }

  if (
    containsAny(input, [
      "family",
      "parents",
      "home",
      "ghar",
      "my parents hate me",
      "my family",
      "home feels heavy",
      "father scolded",
      "mother scolded",
      "parents scolded",
    ])
  ) {
    return "family";
  }

  if (
    containsAny(input, [
      "sad",
      "low",
      "down",
      "depressed",
      "empty",
      "hopeless",
      "broken",
      "numb",
      "udaas",
      "toot gaya",
      "toot gayi",
      "kuch accha nahi lag raha",
    ])
  ) {
    return "sad";
  }

  if (
    containsAny(input, [
      "anxiety",
      "anxious",
      "panic",
      "afraid",
      "nervous",
      "restless",
      "ghabrahat",
      "darr lag raha",
      "panic ho raha",
    ])
  ) {
    return "anxiety";
  }

  return "general";
}

function detectEmotion(text) {
  const input = text.toLowerCase();

  if (
    containsAny(input, [
      "sad", "low", "down", "cry", "crying", "empty", "broken", "hurt",
      "udaas", "toot gaya", "toot gayi", "dil heavy", "bhaari"
    ])
  ) {
    return "sad";
  }

  if (
    containsAny(input, [
      "anxious", "anxiety", "panic", "scared", "fear", "nervous",
      "ghabrahat", "darr", "panic ho raha"
    ])
  ) {
    return "anxious";
  }

  if (
    containsAny(input, [
      "alone", "lonely", "ignored", "left out", "akela", "akeli"
    ])
  ) {
    return "lonely";
  }

  if (
    containsAny(input, [
      "pressure", "overwhelmed", "stress", "stressed", "too much",
      "can't handle", "cannot handle", "overthinking", "dimag shant nahi"
    ])
  ) {
    return "overwhelmed";
  }

  if (
    containsAny(input, [
      "angry", "frustrated", "upset", "annoyed"
    ])
  ) {
    return "angry";
  }

  return "unknown";
}

function detectReason(text) {
  const input = text.toLowerCase();

  if (
    containsAny(input, [
      "breakup", "broke up", "ex", "relationship ended"
    ])
  ) {
    return "breakup";
  }

  if (
    containsAny(input, [
      "exam", "exams", "study", "studies", "assignment", "marks", "result", "teacher"
    ])
  ) {
    return "exam_stress";
  }

  if (
    containsAny(input, [
      "family", "parents", "mother", "father", "ghar", "home pressure"
    ])
  ) {
    return "family_pressure";
  }

  if (
    containsAny(input, [
      "marriage", "shaadi", "wedding", "rishta"
    ])
  ) {
    return "marriage_pressure";
  }

  if (
    containsAny(input, [
      "job", "work", "boss", "office", "career", "future"
    ])
  ) {
    return "job_tension";
  }

  if (
    containsAny(input, [
      "friend", "fight with friend", "friend ignored me", "argument with friend"
    ])
  ) {
    return "friend_issue";
  }

  if (
    containsAny(input, [
      "girlfriend", "boyfriend", "miss her", "miss him", "i miss my girlfriend"
    ])
  ) {
    return "missing_partner";
  }

  return "unknown";
}

function detectConversationStage(userText, recentMessages = []) {
  const input = userText.toLowerCase();

  if (isCrisisMessage(userText)) {
    return "crisis";
  }

  const userMessageCount = (recentMessages || []).filter(
    (msg) => msg.sender === "user"
  ).length;

  if (
  containsAny(input, [
    "because", "due to", "the reason is", "my family", "my exams", "my job",
    "because of", "ghar ki wajah se", "padhai ki wajah se"
  ])
) {
  return "explaining_reason";
}

if (userMessageCount <= 1) {
  return "first_message";
}

  if (
    containsAny(input, [
      "better now", "i feel better", "thank you", "feeling okay now"
    ])
  ) {
    return "recovery";
  }

  return "follow_up";
}

// ------------------------------
// Hinglish comfort reply detection
// ------------------------------
function shouldReplyInHinglish(text) {
  const input = text.toLowerCase();

  const hinglishMarkers = [
    "mujhe",
    "mera",
    "meri",
    "main",
    "mai",
    "hu",
    "hai",
    "nahi",
    "mann",
    "zindagi",
    "akela",
    "akeli",
    "udaas",
    "ghabrahat",
    "bekaar",
    "padhai",
    "dil",
    "dimag",
    "thak gaya",
    "thak gayi",
  ];

  return containsAny(input, hinglishMarkers);
}

// ------------------------------
// Hinglish opening detection
// ------------------------------
function isHinglishEmotionOpeningMessage(text) {
  const input = text.toLowerCase().trim();

  const hinglishEmotionalOpenings = [
    "mera mann udaas hai",
    "mera mann bahut udaas hai",
    "aaj bahut bura lag raha hai",
    "mujhe bahut bura lag raha hai",
    "mujhe sad feel ho raha hai",
    "main sad hu",
    "mai sad hu",
    "main bahut sad hu",
    "mai bahut sad hu",
    "main depressed hu",
    "mai depressed hu",
    "mujhe depressed feel ho raha hai",
    "mera mood bahut off hai",
    "mera mood off hai",
    "andar se toot gaya hu",
    "andar se toot gayi hu",
    "main toot gaya hu",
    "mai toot gaya hu",
    "main toot gayi hu",
    "mai toot gayi hu",
    "dil bahut heavy lag raha hai",
    "mera dil bhaari lag raha hai",
    "bahut akela feel ho raha hai",
    "main akela feel kar raha hu",
    "mai akela feel kar raha hu",
    "main akeli feel kar rahi hu",
    "mai akeli feel kar rahi hu",
    "koi samajhta nahi hai",
    "mujhe koi nahi samajhta",
    "mujhe koi pyaar nahi karta",
    "lagta hai koi pyaar nahi karta",
    "main bahut lonely hu",
    "mai bahut lonely hu",
    "main lonely feel kar raha hu",
    "mai lonely feel kar raha hu",
    "main lonely feel kar rahi hu",
    "mai lonely feel kar rahi hu",
    "mujhe anxiety ho rahi hai",
    "mujhe bahut anxiety ho rahi hai",
    "main anxious hu",
    "mai anxious hu",
    "bahut ghabrahat ho rahi hai",
    "darr lag raha hai",
    "bahut darr lag raha hai",
    "mujhe panic ho raha hai",
    "mera dimag shant nahi ho raha",
    "bahut overthinking ho rahi hai",
    "main overthink kar raha hu",
    "mai overthink kar raha hu",
    "main overthink kar rahi hu",
    "mai overthink kar rahi hu",
    "bahut stress ho raha hai",
    "mujhe stress ho raha hai",
    "main stressed hu",
    "mai stressed hu",
    "bahut pressure feel ho raha hai",
    "sab kuch bahut zyada lag raha hai",
    "sab kuch handle nahi ho raha",
    "main thak gaya hu",
    "mai thak gaya hu",
    "main thak gayi hu",
    "mai thak gayi hu",
    "main mentally tired hu",
    "mai mentally tired hu",
    "main emotionally tired hu",
    "mai emotionally tired hu",
    "main exhausted hu",
    "mai exhausted hu",
    "mera dimag bahut bhara hua hai",
    "kuch accha nahi lag raha",
    "kisi cheez mein mann nahi lag raha",
    "mera kisi cheez mein mann nahi lag raha",
    "jeene ka mann nahi kar raha",
    "ab jeene ka mann nahi karta",
    "zindagi se thak gaya hu",
    "zindagi se thak gayi hu",
    "main khud ko pasand nahi karta",
    "main khud ko pasand nahi karti",
    "main bekaar hu",
    "mai bekaar hu",
    "main failure hu",
    "mai failure hu",
    "main akela pad gaya hu",
    "mai akela pad gaya hu",
    "ghar pe bahut stress hai",
    "family ki wajah se stress hai",
    "parents ki wajah se stress hai",
    "padhai ki wajah se stress hai",
    "exam ki wajah se stress hai",
    "career ko lekar tension hai",
    "future ko lekar tension hai",
    "job ko lekar stress hai",
    "raat ko neend nahi aati",
    "mujhe neend nahi aati",
    "main raat bhar sochta rehta hu",
    "main raat bhar sochti rehti hu",
  ];

  const hinglishStarters = [
    "main",
    "mai",
    "mujhe",
    "mera",
    "meri",
    "andar se",
    "dil",
    "dimag",
    "zindagi",
    "ghar pe",
    "family",
    "parents",
    "padhai",
    "exam",
    "future",
    "career",
  ];

  const hinglishEmotionWords = [
    "udaas",
    "sad",
    "depressed",
    "anxiety",
    "anxious",
    "ghabrahat",
    "panic",
    "darr",
    "stress",
    "stressed",
    "pressure",
    "lonely",
    "akela",
    "akeli",
    "toot",
    "heavy",
    "bhaari",
    "overthinking",
    "overthink",
    "thak",
    "tired",
    "exhausted",
    "mann nahi lag raha",
    "nahi samajhta",
    "bekaar",
    "failure",
    "neend nahi",
    "jeene ka mann nahi",
  ];

  const exactMatch = containsAny(input, hinglishEmotionalOpenings);
  if (exactMatch) return true;

  const hasStarter = containsAny(input, hinglishStarters);
  const hasEmotionWord = containsAny(input, hinglishEmotionWords);

  if (hasStarter && hasEmotionWord) return true;
  if (hasEmotionWord && input.split(" ").length <= 10) return true;

  return false;
}

// ------------------------------
// English opening detection
// ------------------------------
function isEmotionOpeningMessage(text) {
  const input = text.toLowerCase().trim();

  const emotionalOpenings = [
    "sad",
    "i am sad",
    "i'm sad",
    "i feel sad",
    "i am feeling sad",
    "i'm feeling sad",
    "i feel very sad",
    "i am very sad",
    "i'm very sad",
    "i feel so sad",
    "i am so sad",
    "i'm so sad",
    "i feel sad today",
    "i am sad today",
    "i'm sad today",
    "i feel low",
    "i am low",
    "i'm low",
    "i feel down",
    "i am down",
    "i'm down",
    "i feel unhappy",
    "i am unhappy",
    "i'm unhappy",
    "i feel miserable",
    "i feel heartbroken",
    "my heart feels heavy",
    "my chest feels heavy",
    "my heart hurts",
    "i feel like crying",
    "i want to cry",
    "i am crying",
    "i'm crying",
    "i keep crying",
    "i cried today",
    "i don't feel okay",
    "i dont feel okay",
    "i am not okay",
    "i'm not okay",
    "i feel broken",
    "i am broken",
    "i'm broken",
    "i feel empty",
    "i am empty",
    "i'm empty",
    "i feel numb",
    "i am numb",
    "i'm numb",
    "i feel dead inside",
    "i feel lost",
    "i am lost",
    "i'm lost",
    "i feel hopeless",
    "i am hopeless",
    "i'm hopeless",
    "everything feels dark",
    "i feel like giving up",
    "i am tired of everything",
    "i'm tired of everything",
    "i am depressed",
    "i'm depressed",
    "i feel depressed",
    "i am feeling depressed",
    "i'm feeling depressed",
    "i feel very depressed",
    "i am very depressed",
    "i'm very depressed",
    "i feel mentally low",
    "my mood is very low",
    "i have no energy",
    "i feel mentally exhausted",
    "i feel mentally drained",
    "i feel emotionally exhausted",
    "i feel emotionally drained",
    "i feel emotionally tired",
    "i am emotionally tired",
    "i'm emotionally tired",
    "i feel drained",
    "i am drained",
    "i'm drained",
    "i feel exhausted",
    "i am exhausted",
    "i'm exhausted",
    "i feel like nothing matters",
    "i feel like life has no meaning",
    "i don't enjoy anything",
    "i dont enjoy anything",
    "nothing makes me happy",
    "i feel disconnected from everything",
    "i feel disconnected from everyone",
    "i have anxiety",
    "i feel anxiety",
    "i am anxious",
    "i'm anxious",
    "i feel anxious",
    "i am feeling anxious",
    "i'm feeling anxious",
    "i feel nervous",
    "i am nervous",
    "i'm nervous",
    "i feel scared",
    "i am scared",
    "i'm scared",
    "i feel afraid",
    "i am afraid",
    "i'm afraid",
    "i feel panic",
    "i am panicking",
    "i'm panicking",
    "i feel panicked",
    "i am panicked",
    "i'm panicked",
    "i feel like panicking",
    "i feel restless",
    "i am restless",
    "i'm restless",
    "my mind won't stop",
    "my thoughts won't stop",
    "my mind is racing",
    "i cannot stop thinking",
    "i can't stop thinking",
    "i am overthinking",
    "i'm overthinking",
    "i feel overwhelmed",
    "i am overwhelmed",
    "i'm overwhelmed",
    "everything feels too much",
    "i feel under pressure",
    "i am under pressure",
    "i'm under pressure",
    "i feel tense",
    "i am tense",
    "i'm tense",
    "my chest feels tight",
    "i feel pressure in my chest",
    "i feel breathless",
    "i feel shaky",
    "i feel uneasy",
    "i don't feel safe",
    "i dont feel safe",
    "i feel unsafe",
    "i am stressed",
    "i'm stressed",
    "i feel stressed",
    "i am feeling stressed",
    "i'm feeling stressed",
    "i feel very stressed",
    "i am very stressed",
    "i'm very stressed",
    "i feel too stressed",
    "i am under stress",
    "i'm under stress",
    "i feel pressure",
    "i feel burdened",
    "i feel mentally tired",
    "i am mentally tired",
    "i'm mentally tired",
    "i feel burned out",
    "i am burned out",
    "i'm burned out",
    "i feel burnout",
    "i have burnout",
    "too much is going on",
    "everything is too much for me",
    "i cannot handle this pressure",
    "i can't handle this pressure",
    "i feel like i can't manage",
    "i feel like i cannot manage",
    "i feel lonely",
    "i am lonely",
    "i'm lonely",
    "i feel very lonely",
    "i am very lonely",
    "i'm very lonely",
    "i am alone",
    "i'm alone",
    "i feel alone",
    "i feel left out",
    "i feel isolated",
    "i am isolated",
    "i'm isolated",
    "i feel unwanted",
    "i feel ignored",
    "nobody understands me",
    "no one understands me",
    "nobody cares about me",
    "no one cares about me",
    "nobody listens to me",
    "no one listens to me",
    "i have no one",
    "i feel like i have no one",
    "i feel unseen",
    "i feel invisible",
    "i feel abandoned",
    "everyone leaves me",
    "i feel like no one is there for me",
    "i hate myself",
    "i don't like myself",
    "i dont like myself",
    "i feel useless",
    "i am useless",
    "i'm useless",
    "i feel worthless",
    "i am worthless",
    "i'm worthless",
    "i feel like a burden",
    "i am a burden",
    "i'm a burden",
    "i feel unlovable",
    "i am not good enough",
    "i'm not good enough",
    "i feel like a failure",
    "i am a failure",
    "i'm a failure",
    "i feel weak",
    "i feel ashamed",
    "i am ashamed",
    "i'm ashamed",
    "i feel guilty",
    "i am guilty",
    "i'm guilty",
    "i blame myself",
    "everything is my fault",
    "i am the problem",
    "i'm the problem",
    "my parents hate me",
    "my family does not understand me",
    "my family doesn't understand me",
    "my family does not support me",
    "my family doesn't support me",
    "i feel alone in my family",
    "my family hurts me",
    "my family makes me cry",
    "i feel unsafe at home",
    "i don't feel good at home",
    "i dont feel good at home",
    "home feels heavy",
    "my parents don't listen to me",
    "my parents dont listen to me",
    "my relationship is hurting me",
    "i am heartbroken",
    "i'm heartbroken",
    "i feel heartbroken",
    "i miss someone badly",
    "i feel rejected",
    "i got hurt in love",
    "i feel unloved",
    "no one loves me",
    "my partner hurt me",
    "i can't move on",
    "i cannot move on",
    "i miss my ex",
    "i am stressed about exams",
    "i'm stressed about exams",
    "i feel stressed about exams",
    "i am worried about exams",
    "i'm worried about exams",
    "exams are stressing me",
    "studies are stressing me",
    "my studies are stressing me",
    "i am scared of exams",
    "i'm scared of exams",
    "i feel anxious about exams",
    "i cannot focus on studies",
    "i can't focus on studies",
    "i am unable to study",
    "i'm unable to study",
    "i feel like i will fail exams",
    "my results are stressing me",
    "my marks are stressing me",
    "i am stressed about my career",
    "i'm stressed about my career",
    "i feel stressed about my career",
    "i am worried about my future",
    "i'm worried about my future",
    "i feel worried about my future",
    "my future scares me",
    "career pressure is too much",
    "job stress is too much",
    "i am not getting a job",
    "i'm not getting a job",
    "i feel hopeless about my career",
    "i feel stuck in life",
    "i am stuck in life",
    "i'm stuck in life",
    "i can't sleep",
    "i cannot sleep",
    "i am not able to sleep",
    "i'm not able to sleep",
    "my sleep is disturbed",
    "i have insomnia",
    "i feel restless at night",
    "my mind keeps me awake",
    "i overthink at night",
    "i cry at night",
    "i don't want to live",
    "i dont want to live",
    "i do not want to live",
    "i want to die",
    "i want die",
    "i want to end my life",
    "i feel like dying",
    "i want to disappear",
    "i want everything to end",
    "i cannot do this anymore",
    "i can't do this anymore",
    "i am done with life",
    "i'm done with life",
    "life feels pointless",
    "i don't see a reason to live",
    "i dont see a reason to live",
  ];

  const emotionalStarters = [
    "i am",
    "i'm",
    "i feel",
    "i am feeling",
    "i'm feeling",
    "my heart feels",
    "my chest feels",
    "my mind feels",
    "everything feels",
    "nothing feels",
    "life feels",
    "home feels",
  ];

  const emotionKeywords = [
    "sad",
    "depressed",
    "low",
    "down",
    "broken",
    "empty",
    "hopeless",
    "lost",
    "numb",
    "cry",
    "crying",
    "alone",
    "lonely",
    "unwanted",
    "worthless",
    "useless",
    "burden",
    "failure",
    "anxious",
    "anxiety",
    "panic",
    "afraid",
    "scared",
    "nervous",
    "restless",
    "overthinking",
    "overwhelmed",
    "stressed",
    "stress",
    "burnout",
    "drained",
    "exhausted",
    "tired",
    "unloved",
    "heartbroken",
    "unsafe",
    "pressure",
  ];

  const exactMatch = containsAny(input, emotionalOpenings);
  if (exactMatch) return true;

  const hasStarter = containsAny(input, emotionalStarters);
  const hasEmotionWord = containsAny(input, emotionKeywords);

  if (hasStarter && hasEmotionWord) return true;
  if (hasEmotionWord && input.split(" ").length <= 8) return true;

  return false;
}

// ------------------------------
// Wrapper for any emotional opening
// ------------------------------
function isAnyEmotionOpeningMessage(text) {
  return isEmotionOpeningMessage(text) || isHinglishEmotionOpeningMessage(text);
}

// ------------------------------
// Simple greeting flow
// ------------------------------
function getSimpleGreetingReply(text) {
  const input = text.toLowerCase().trim();

  const greetings = [
    "hi",
    "hello",
    "hey",
    "hii",
    "hiii",
    "hy",
    "hello bot",
    "hello cove",
    "hey cove",
  ];

  if (greetings.includes(input)) {
    return "Hello 💙 How are you feeling today?";
  }

  const emotionalOpeners = [
    "sad",
    "i am sad",
    "i'm sad",
    "i feel sad",
    "feeling sad",
    "i am feeling sad",
    "i'm feeling sad",
    "i am feeling sad today",
    "i'm feeling sad today",
    "i feel sad today",
    "i feel low",
    "i am low",
    "i'm low",
    "i feel broken",
    "i feel lonely",
    "i am lonely",
    "i'm lonely",
    "i feel anxious",
    "i am anxious",
    "i'm anxious",
    "i feel stressed",
    "i am stressed",
    "i'm stressed",
    "mujhe bahut bura lag raha hai",
    "main sad hu",
    "mai sad hu",
    "main low feel kar raha hu",
    "main low feel kar rahi hu",
    "bahut stress ho raha hai",
    "mujhe anxiety ho rahi hai",
    "bahut akela feel ho raha hai"
  ];

  if (emotionalOpeners.includes(input)) {
    return "Why are you feeling like this?";
  }

  return null;
}

// ------------------------------
// Hinglish comfort replies
// ------------------------------
function generateHinglishComfortReply(text) {
  const category = detectConcernType(text);

  const replies = {
    exam: [
      "Mujhe afsos hai ki yeh baat tumhe hurt kar gayi. Teacher ya padhai se related pressure kabhi kabhi dil par zyada lag jata hai. Please khud ko itna hard judge mat karo. Yeh ek moment hai, tumhari value nahi.",
      "Mujhe afsos hai ki padhai ya teacher wali baat ne tumhe itna disturb kiya. Aise moments hurt karte hain, aur yeh feel karna bilkul valid hai. Thoda slow ho jao, khud ko blame mat karo."
    ],
    job: [
      "Mujhe afsos hai ki career aur future ka pressure tumhe itna disturb kar raha hai. Jab sab kuch unclear lagta hai tab andar se bahut thakan hoti hai. Bas ek chhota step lo, aur khud par thoda soft raho.",
      "Job aur future ka stress dil aur dimag dono ko heavy kar deta hai. Tumhari value sirf result se decide nahi hoti. Abhi ek hi small next step par focus karo."
    ],
    lonely: [
      "Mujhe afsos hai ki tum itna akela feel kar rahe ho. Aisa feel hona bahut painful hota hai. Tum important ho, aur tumhe sab kuch akela carry nahi karna chahiye.",
      "Akela feel karna andar se hurt karta hai. Jo tum feel kar rahe ho woh sach mein important hai. Thoda sa gentle raho apne saath."
    ],
    overthinking: [
      "Mujhe afsos hai ki tumhara dimag itna bhara hua lag raha hai. Overthinking chhoti cheez ko bhi bahut bada bana deti hai. Abhi sab kuch solve mat karo, bas thoda slow ho jao.",
      "Jab dimag baar baar same cheez sochta rehta hai tab body bhi tired feel karti hai. Tum galat nahi ho, bas overload feel kar rahe ho."
    ],
    sleep: [
      "Mujhe afsos hai ki neend tumse door ho gayi hai. Jab neend disturb hoti hai tab dimag aur emotions dono heavy lagte hain. Please khud ko blame mat karo.",
      "Raat ko neend na aana aur overthinking bahut exhausting hota hai. Abhi bas body ko thoda calm karne ki koshish karo."
    ],
    relationship: [
      "Mujhe afsos hai ki yeh relationship wali cheez tumhe itna hurt kar rahi hai. Dil ka pain bahut deep hota hai, aur jo tum feel kar rahe ho woh bilkul valid hai.",
      "Relationship ka hurt bahut andar tak chala jata hai. Abhi khud ke saath thoda gentle raho."
    ],
    family: [
      "Mujhe afsos hai ki family ki wajah se tum itna pressure feel kar rahe ho. Ghar ki tension sabse zyada heavy lag sakti hai. Tum akela nahi ho.",
      "Family stress sach mein bahut emotionally draining hota hai. Tumhari feelings important hain."
    ],
    sad: [
      "Mujhe afsos hai ki tum itna low feel kar rahe ho. Jo tum feel kar rahe ho woh important hai. Khud par thoda soft raho, yeh moment tumhari poori life define nahi karta.",
      "Tumhara dil abhi bahut heavy lag raha hai. Main khush hoon ki tumne yeh andar rakhne ke bajay bol diya."
    ],
    anxiety: [
      "Mujhe afsos hai ki tumhe itni anxiety aur ghabrahat ho rahi hai. Jab mind aur body dono alert feel karte hain tab sab kuch aur scary lagta hai. Thoda slow ho jao.",
      "Anxiety bahut exhausting hoti hai, aur jo tum feel kar rahe ho woh real hai. Abhi sab kuch ek saath mat socho."
    ],
    general: [
      "Mujhe afsos hai ki tum itna heavy feel kar rahe ho. Jo bhi tum carry kar rahe ho woh important hai. Tumhe sab kuch akela handle nahi karna chahiye.",
      "Main samajh sakta hoon ki abhi cheezein bahut heavy lag rahi hain. Ek ek step lena enough hai."
    ],
  };

  const list = replies[category] || replies.general;
  return list[Math.floor(Math.random() * list.length)];
}

function generateHinglishOpeningReply(text) {
  return "Mujhe afsos hai ki tum aisa feel kar rahe ho. Tum aisa kyun feel kar rahe ho?";
}

// ------------------------------
// English opening replies
// ------------------------------
function generateEmotionOpeningReply(text) {
  const input = text.toLowerCase();

  if (input.includes("sad") || input.includes("low")) {
    return "I’m sorry you’re feeling sad today. Why are you feeling like this?";
  }

  if (
    input.includes("anxiety") ||
    input.includes("anxious") ||
    input.includes("panic")
  ) {
    return "I’m sorry you’re feeling this anxiety right now. What has been making you feel like this?";
  }

  if (
    input.includes("stress") ||
    input.includes("stressed") ||
    input.includes("pressure")
  ) {
    return "It sounds like a lot is weighing on you right now. What has been making you feel like this?";
  }

  if (
    input.includes("lonely") ||
    input.includes("alone")
  ) {
    return "I’m sorry you’re feeling alone right now. What has been making you feel like this?";
  }

  return "I’m sorry you’re feeling this way. Why are you feeling like this?";
}

// ------------------------------
// Fallback comfort replies
// ------------------------------
function generateComfortReply(text) {
  const type = detectConcernType(text);

  const replies = {
    exam: "I’m really sorry this has upset you. Sometimes a teacher’s words, exam pressure, or study stress can hurt more than people realize. Please do not be too hard on yourself right now. One difficult moment does not define your worth.",
    job: "I’m really sorry you’re going through this. Career stress can make the future feel very heavy, and that can hurt deeply. Please remember that this phase does not define your value.",
    lonely: "I’m really sorry you’re feeling alone right now. That kind of feeling can be very painful, and it can make everything seem heavier than usual. You deserve care and kindness in this moment.",
    overthinking: "I’m really sorry your mind feels so crowded right now. Overthinking can make even small things feel much bigger, and that can leave you mentally exhausted. Please be gentle with yourself.",
    sleep: "I’m really sorry you’re dealing with this. When sleep becomes difficult, the mind and body can both feel heavy and tired. Please do not blame yourself for that right now.",
    relationship: "I’m really sorry you’re carrying this pain. Relationship stress can touch the heart very deeply, and it makes sense if you feel hurt or emotionally tired.",
    family: "I’m really sorry this is weighing on you. Family stress can feel especially heavy because it touches the place where you want peace and support.",
    sad: "I’m really sorry you’re feeling this low right now. Sadness can make the heart feel very heavy, and sometimes even simple things feel hard. Please do not be harsh with yourself.",
    anxiety: "I’m really sorry you’re feeling this fear and tension right now. Anxiety can make your mind race and your body feel unsafe, even when you are trying your best to stay strong.",
    general: "I’m really sorry you’re feeling this way. What you are carrying sounds heavy, and it makes sense that your mind feels tired right now.",
  };

  return replies[type];
}

// ------------------------------
// Off-topic reply
// ------------------------------
function buildOffTopicReply() {
  const replies = [
    "Hey 🙂 I didn’t fully understand that. Do you want to share what’s on your mind?",
    "I’m here with you 💙 You can tell me how you are feeling.",
    "Hmm, I didn’t catch that properly. Want to tell me what you’re feeling?",
    "i didn't get it what is bothering you 💙",
    "oh,hooo i didn't get it, I’m here to listen 🙂"
  ];

  return replies[Math.floor(Math.random() * replies.length)];
}

// ------------------------------
// Emotional analysis
// ------------------------------
async function analyzeUserMessage(text, category) {
  const prompt = `
You are analyzing a user's emotional message for a mental health support chatbot.

Return ONLY valid JSON.
Do not add markdown.
Do not add explanation.

User message: "${text}"
Detected category: "${category}"

Return this exact JSON shape:
{
  "emotion": "one short word like sadness, fear, stress, loneliness, hopelessness, anxiety, overwhelm",
  "topic": "short phrase",
  "intensity": "low or medium or high",
  "needs_breathing": true,
  "needs_grounding": false,
  "needs_practical_steps": true,
  "main_need": "comfort or calming or motivation or emotional support or direction",
  "best_tone": "warm and gentle"
}
`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const textResponse = cleanText(response.text());
    const parsed = safeJsonParse(textResponse);

    if (parsed) return parsed;
  } catch (error) {
    console.error("Emotion analysis error:", error);
  }

  return {
    emotion: "stress",
    topic: category,
    intensity: "medium",
    needs_breathing: true,
    needs_grounding: false,
    needs_practical_steps: true,
    main_need: "comfort",
    best_tone: "warm and gentle",
  };
}

function getSupportiveReply({ emotion, reason, stage }) {
  if (stage === "crisis") {
    return "I’m really sorry you’re feeling this overwhelmed right now. You matter, and you deserve immediate support. Please reach out to a trusted person near you right now or contact emergency help. Are you safe at this moment?";
  }

  if (stage === "first_message") {
    if (emotion === "sad") {
      return "I’m really sorry you’re feeling low right now. Do you want to tell me what is making today feel heavy for you?";
    }

    if (emotion === "anxious") {
      return "That sounds really hard. Anxiety can make everything feel louder inside. Do you want to share what is making you feel this way today?";
    }

    if (emotion === "lonely") {
      return "I’m really sorry you’re feeling alone. That can hurt deeply. Do you want to tell me what happened?";
    }

    if (emotion === "overwhelmed") {
      return "It sounds like a lot is sitting on your heart and mind right now. Do you want to tell me what is making things feel this heavy?";
    }

    return "I’m here with you. Do you want to share what has been weighing on your mind?";
  }

  if (stage === "explaining_reason") {
    if (reason === "marriage_pressure") {
      return "That sounds very heavy. Pressure around marriage can make a person feel trapped, emotionally tired, and deeply stressed. You do not have to carry that alone. What part of this is hurting you the most right now?";
    }

    if (reason === "family_pressure") {
      return "Family pressure can hurt deeply because it comes from people whose support we hope for. It makes sense that this is affecting you so strongly. What part feels hardest for you right now?";
    }

    if (reason === "breakup") {
      return "Breakups can leave a very deep ache, especially when memories keep coming back. What you are feeling is real. What has been hurting you the most since this happened?";
    }

    if (reason === "exam_stress") {
      return "Exam pressure can become mentally exhausting, especially when your mind feels like it has no rest. It makes sense that you feel this way. What part is stressing you the most right now?";
    }

    if (reason === "job_tension") {
      return "Job and future tension can slowly drain confidence and peace of mind. It makes sense that this is affecting you emotionally. What part feels the heaviest right now?";
    }

    if (reason === "friend_issue") {
      return "Conflict with a friend can hurt a lot, especially when that person mattered to you. That pain is real. What happened between you two?";
    }

    if (reason === "missing_partner") {
      return "Missing someone you love can feel very heavy, especially when memories keep returning. That ache is real. What do you miss most right now?";
    }

    return "That sounds really painful. Thank you for trusting me with it. What is hurting you the most right now?";
  }

  if (stage === "follow_up") {
    return "I’m listening. Tell me a little more about what is hurting you the most right now.";
  }

  if (stage === "recovery") {
    return "I’m really glad you’re feeling a little better 💙 Even a small step matters. What do you think helped even a little?";
  }

  return "I’m here for you. Tell me more, and we will take it slowly together.";
}

// ------------------------------
// AI comfort reply
// ------------------------------
async function generateEmpatheticReply(userText, category, analysis) {
  const prompt = `
You are COVE, a deeply caring mental health support chatbot.

You must reply in this exact order:
1. First comfort the user emotionally.
2. Do not give breathing tips yet.
3. Do not give exercises yet.
4. End with one short line that gently prepares them for the next step.

Very important rules:
- Use very simple English.
- Use one warm paragraph.
- Sound kind, calm, soft, and human.
- Do not sound robotic or academic.
- Do not use bullet points.
- Do not give advice yet.
- Do not diagnose illness.
- Do not mention that you are an AI.

User message: "${userText}"

Detected category: "${category}"

Emotional analysis:
- emotion: ${analysis.emotion}
- topic: ${analysis.topic}
- intensity: ${analysis.intensity}
- main_need: ${analysis.main_need}
- tone: ${analysis.best_tone}

Now write the final comfort-first reply only.
`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const reply = cleanText(response.text());

    if (reply && reply.length > 60) return reply;
  } catch (error) {
    console.error("Empathetic reply error:", error);
  }

  return generateComfortReply(userText);
}

// ------------------------------
// Recent context helpers
// ------------------------------
async function getRecentMessages(chatId, limit = 8) {
  const { data, error } = await supabase
    .from("chat_messages")
    .select("message, sender")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Recent message fetch error:", error);
    return [];
  }

  return (data || []).slice(-limit);
}

function isFollowUpReply(text) {
  const input = text.toLowerCase().trim();

  const commonFollowUps = [
    // family
"because of my family",
"because of family",
"because of my mother",
"because of my father",
"fight with my mother",
"fight with my father",
"fight with my parents",
"i had fight with my mother",
"i had fight with my father",
"i fought with my mother",
"i fought with my father",
"argument with my mother",
"argument with my father",
"my mother",
"my father",
"my parents",
"mother",
"father",
"parents",
"family issue",
"family problem",
"ghar ki problem",
"ghar ka pressure",

// love / relationship
"because of my relationship",
"because of my boyfriend",
"because of my girlfriend",
"because of my partner",
"love problem",
"relationship problem",
"my relationship",
"my boyfriend",
"my girlfriend",
"my partner",
"my ex",
"breakup",
"break up",
"he left me",
"she left me",
"my boyfriend left me",
"my girlfriend left me",
"i miss my ex",
"i miss her",
"i miss him",
"heartbreak",
"heartbroken",
"love failure",
"rejected in love",

// friendship
"because of my friend",
"because of my friends",
"my friend",
"my friends",
"friendship problem",
"friend problem",
"fight with my friend",
"i fought with my friend",
"argument with my friend",
"my friend ignored me",
"my friend left me",
"my friends ignore me",
"no friends",
"friend betrayed me",
"friendship issue",

// study
"because of my studies",
"because of study",
"because of exams",
"because of exam",
"study problem",
"studies problem",
"exam problem",
"my studies",
"my study",
"my exams",
"my exam",
"my subject",
"my subjects",
"my result",
"my marks",
"my score",
"assignment pressure",
"exam pressure",
"study pressure",
"college pressure",
"university pressure",
"teacher problem",
"teacher scolded me",
"teacher shouted at me",
"maths problem",

// job / career
"because of my job",
"because of my career",
"because of work",
"because of my future",
"job problem",
"career problem",
"future problem",
"my job",
"my career",
"my future",
"my work",
"work pressure",
"office pressure",
"boss problem",
"interview stress",
"not getting a job",
"career tension",
"future tension",

// general life
"life problem",
"general life problem",
"my life",
"because of my life",
"everything is going wrong",
"nothing is going right",
"all problems",
"everything",
"my whole life",
"my situation",
"my problems",
"too many problems",

// self-worth
"i hate myself",
"i feel useless",
"i feel worthless",
"i am not enough",
"i am not good enough",
"i feel like a failure",
"i am a burden",
"i feel like a burden",

// loneliness
"i feel alone",
"i feel lonely",
"loneliness",
"i have no one",
"no one understands me",
"no one cares about me",

// overthinking / sleep
"overthinking",
"i overthink a lot",
"my thoughts",
"my mind",
"sleep problem",
"i cant sleep",
"i can't sleep",
"i cannot sleep",
"insomnia",
"night overthinking",
    "my studies",
    "studies",
    "my exams",
    "exams",
    "my job",
    "job",
    "my career",
    "career",
    "my family",
    "family",
    "my relationship",
    "relationship",
    "my future",
    "future",
    "my life",
    "life",
    "everything",
    "all of it",
    "all",
    "nothing",
    "college",
    "university",
    "work",
    "my work",
    "my stress",
    "my pressure",
    "my subjects",
    "subject",
    "maths",
    "math",
    "science",
    "marks",
    "score",
    "my marks",
    "my score",
    "study pressure",
    "exam pressure",
    "teacher scolded me today",
    "teacher scolded me",
    "teacher shouted at me",
    "sir scolded me",
    "maam scolded me",
    "ma'am scolded me",
    "friend ignored me",
    "my teacher",
    "padhai",
    "future ka pressure",
    "career",
    "ghar",
    "family pressure",
  ];

  return commonFollowUps.includes(input);
}

function didBotAskFollowUp(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return false;

  const lastBotMessage = [...messages].reverse().find(
    (msg) => msg && msg.sender === "bot"
  );

  if (!lastBotMessage || !lastBotMessage.message) return false;

  const text = String(lastBotMessage.message).toLowerCase();

  return (
    text.includes("why are you feeling like this") ||
    text.includes("what has been making you feel like this") ||
    text.includes("don't worry tell me what's going on in your mind") ||
    text.includes("what happened") ||
    text.includes("would you like to share what happened") ||
    text.includes("what is hurting you the most right now") ||
    text.includes("what has been troubling you today") ||
    text.includes("kis wajah se tum aisa feel kar rahe ho") ||
    text.includes("sabse zyada kya hurt kar raha hai")
  );
}

function buildContextText(messages) {
  return messages
    .map((msg) => `${msg.sender === "user" ? "User" : "COVE"}: ${msg.message}`)
    .join("\n");
}

async function generateTopicAdviceReply(userText, contextText) {
  const input = userText.toLowerCase();

  if (
  input.includes("can't sleep") ||
  input.includes("cant sleep") ||
  input.includes("cannot sleep") ||
  input.includes("sleep problem") ||
  input.includes("insomnia") ||
  input.includes("overthinking") ||
  input.includes("my mind won't stop") ||
  input.includes("my thoughts won't stop")
) {
  return "I’m really sorry your mind feels so restless right now. Sleep problems and overthinking can make everything feel even heavier. Please try not to fight every thought at once. Let us slow it down gently. Is your mind more troubled by fear, sadness, or pressure right now?";
}

  if (
  input.includes("i hate myself") ||
  input.includes("i feel useless") ||
  input.includes("i feel worthless") ||
  input.includes("i am not good enough") ||
  input.includes("i feel like a failure") ||
  input.includes("i am a burden")
) {
  return "I’m really sorry you are feeling this way about yourself. These thoughts can feel very painful, but they do not define your true worth. Right now, please try not to judge yourself so harshly. What happened that made you feel this way about yourself today?";
}

  if (
  input.includes("life problem") ||
  input.includes("life is not going good") ||
  input.includes("everything is going wrong") ||
  input.includes("nothing is going right") ||
  input.includes("too many problems") ||
  input.includes("my whole life")
) {
  return "I’m really sorry life feels this heavy right now. When many problems come together, the mind and heart can both feel tired at the same time. Please do not pressure yourself to fix everything at once. Let us take one small part first. What feels like the biggest problem right now?";
}

  if (
  input.includes("friend problem") ||
  input.includes("friendship problem") ||
  input.includes("fight with my friend") ||
  input.includes("argument with my friend") ||
  input.includes("friend ignored me") ||
  input.includes("friend left me") ||
  input.includes("friend betrayed me") ||
  input.includes("no friends")
) {
  return "I’m really sorry this friendship issue is hurting you. Pain from friends can feel very heavy because we expect comfort, trust, and understanding from them. Please do not ignore your feelings. What part of this friendship situation hurt you the most?";
}

if (
  input.includes("breakup") ||
  input.includes("break up") ||
  input.includes("boyfriend") ||
  input.includes("girlfriend") ||
  input.includes("partner") ||
  input.includes("my ex") ||
  input.includes("heartbroken") ||
  input.includes("love problem")
) {
  return "I’m really sorry this love situation is hurting you. Relationship pain can feel very deep because it touches the heart so strongly. Please do not force yourself to feel okay immediately. Take this slowly and gently. What part of this relationship situation is hurting you the most right now?";
}

  if (
  input.includes("miss my friend") ||
  input.includes("i miss my friend") ||
  input.includes("missing my friend") ||
  input.includes("i miss him") ||
  input.includes("i miss her") ||
  input.includes("miss my best friend") ||
  input.includes("thinking about my friend")
) {
  return "I’m really sorry you’re feeling this way. Missing a friend can make your heart feel very heavy, especially when they were an important part of your life. It shows how much you cared about that connection. Please be gentle with yourself — these feelings are completely natural, and you don’t have to rush to feel okay.";
}

  if (
  input.includes("fight with friend") ||
  input.includes("argument with friend") ||
  input.includes("friend fight") ||
  input.includes("friend problem")
) {
  return "I’m really sorry this situation with your friend is hurting you. Conflicts with people we care about can feel very painful and confusing. Please don’t rush to fix everything immediately. Give yourself a little emotional space first.";
}

  if (
  input.includes("miss her") ||
  input.includes("miss my girlfriend") ||
  input.includes("remembering her") ||
  input.includes("thinking about her")
) {
  return "I’m really sorry you’re feeling this way. Missing someone you love can make your heart feel very heavy and emotional. It shows how deeply you cared, and that is not a weakness. Please be gentle with yourself while going through this.";
}

  if (
  input.includes("tension") ||
  input.includes("future") ||
  input.includes("future pressure")
) {
  return "I’m really sorry this future tension is stressing you. When things feel uncertain, the mind can quickly get overwhelmed. Please try not to think about everything at once. Just one small step at a time is enough for now.";
}

  if (
  input.includes("family pressure") ||
  input.includes("parents pressure") ||
  input.includes("home pressure")
) {
  return "I’m really sorry this family pressure is hurting you. When expectations come from family, it can feel very heavy emotionally because it touches your personal space deeply. Please don’t blame yourself for feeling overwhelmed. Your feelings are valid.";
}

  if (
  input.includes("job") ||
  input.includes("career") ||
  input.includes("work") ||
  input.includes("office")
) {
  return "I’m really sorry this job or career pressure is weighing on you. Work stress can make everything feel uncertain and exhausting inside. Please don’t judge yourself too harshly right now. You are trying, and that matters more than you think.";
}

  if (
    input.includes("teacher scold") ||
    input.includes("teacher scolded") ||
    input.includes("teacher shouted") ||
    input.includes("sir scolded") ||
    input.includes("mam scolded") ||
    input.includes("ma'am scolded") ||
    input.includes("teacher yelled")
  ) {
    return "I’m sorry that happened. Being scolded by a teacher can feel really upsetting, especially when you are already hurt inside. Please do not be too hard on yourself — this moment does not define your worth, and difficult moments like this can happen in life sometimes. Try to remind yourself that one hard moment does not mean you are bad or a failure.";
  }

  if (
  input.includes("breakup") ||
  input.includes("break up") ||
  input.includes("relationship") ||
  input.includes("ex") ||
  input.includes("heartbroken")
) {
  return "I’m really sorry this relationship pain is hurting you. Breakups and emotional attachment can leave a deep emptiness, and it is completely okay to feel this way. Please do not rush yourself to move on quickly. Healing takes time, and right now you deserve kindness and emotional space.";
}

  if (
    input.includes("parents scolded") ||
    input.includes("family scolded") ||
    input.includes("father scolded") ||
    input.includes("mother scolded")
  ) {
    return "I’m sorry that happened. Being scolded at home can hurt deeply because we usually expect comfort from family. Please do not keep blaming yourself for this one moment. Right now, be gentle with yourself and remember that one hard moment does not decide your value.";
  }

  if (
    input.includes("friend ignored me") ||
    input.includes("no one talks to me") ||
    input.includes("they ignored me")
  ) {
    return "I’m sorry that happened. Being ignored can hurt much more than people realize, and it can make the heart feel very heavy. Please do not think this means you are unimportant. Right now, be gentle with yourself and remember that your value does not depend on one person’s behavior.";
  }

  if (
    input.includes("exam") ||
    input.includes("studies") ||
    input.includes("study") ||
    input.includes("marks") ||
    input.includes("result")
  ) {
    return "I’m really sorry this study pressure is hurting you right now. When exams or marks go badly, the mind can start overthinking very quickly. Please do not try to solve everything at once. Start with one small topic, one small note, and one short step at a time — that is enough for now.";
  }

  if (
    input.includes("job") ||
    input.includes("career") ||
    input.includes("future")
  ) {
    return "I’m really sorry this career pressure is weighing on you. Future-related stress can make everything feel uncertain and heavy inside. Please do not judge yourself too harshly right now. Just focus on one small next step, because slow progress still matters.";
  }

  if (
    input.includes("breakup") ||
    input.includes("relationship") ||
    input.includes("heartbroken") ||
    input.includes("rejected")
  ) {
    return "I’m really sorry this relationship pain is hurting you. Emotional pain can feel very deep, and it is okay that this affected you so much. Please do not force yourself to be okay immediately. Give yourself a little softness and emotional space right now.";
  }

  if (
    input.includes("marriage") ||
    input.includes("shaadi") ||
    input.includes("wedding") ||
    input.includes("rishta")
  ) {
    return "I’m really sorry this marriage pressure is hurting you. Pressure around marriage can feel very heavy because it affects your heart, your future, and your sense of freedom all at once. Please do not blame yourself for feeling overwhelmed by this. What you are feeling is real, and you deserve kindness and space while dealing with it.";
  }

  if (
    input.includes("family") ||
    input.includes("parents") ||
    input.includes("home")
  ) {
    return "I’m really sorry this family situation is hurting you. Home pressure can feel very heavy because it affects the heart deeply. Please do not carry all of this alone inside. Right now, try to calm yourself first and take one small emotional step at a time.";
  }

  const prompt = `
You are COVE, a deeply caring mental health support chatbot.

The user first shared an emotion.
Now the user has shared the reason behind that feeling.

Your task:
1. Comfort the user warmly.
2. Normalize the pain gently without dismissing it.
3. Reassure them kindly.
4. Do not give joke, music, video, or breathing in this message.
5. Do not ask too many questions.
6. Use simple, very human English.
7. Keep it to one caring paragraph.
8. Never say "that is a small thing" in a dismissive way.
9. Sound emotionally supportive, like a kind person.

Conversation context:
${contextText}

User's latest message:
"${userText}"

Write only the final reply.
`;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const reply = cleanText(response.text());

    if (reply && reply.length > 40) return reply;
  } catch (error) {
    console.error("Topic advice reply error:", error);
  }

  return "I’m really sorry that happened. Even things that seem small from outside can hurt deeply when they happen to us. Please don’t be too hard on yourself right now. This moment will pass, and you deserve kindness while you are dealing with it.";
}

function detectMood(text) {
  const input = text.toLowerCase();

  if (
    input.includes("happy") ||
    input.includes("great") ||
    input.includes("excited")
  ) {
    return { label: "Happy 😊", score: 5 };
  }

  if (
    input.includes("good") ||
    input.includes("better") ||
    input.includes("fine")
  ) {
    return { label: "Better 🙂", score: 4 };
  }

  if (
    input.includes("okay") ||
    input.includes("normal") ||
    input.includes("alright")
  ) {
    return { label: "Okay 😐", score: 3 };
  }

  if (
    input.includes("sad") ||
    input.includes("low") ||
    input.includes("upset") ||
    input.includes("cry")
  ) {
    return { label: "Sad 😢", score: 2 };
  }

  if (
    input.includes("anxious") ||
    input.includes("stress") ||
    input.includes("worried") ||
    input.includes("panic")
  ) {
    return { label: "Anxious 😟", score: 2 };
  }

  if (
    input.includes("angry") ||
    input.includes("frustrated") ||
    input.includes("hate")
  ) {
    return { label: "Angry 😠", score: 1 };
  }

  return { label: "Neutral 😐", score: 3 };
}



// ------------------------------
// Logout
// ------------------------------
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await supabase.auth.signOut();
    window.location.href = "login.html";
  });
}

// ------------------------------
// New chat
// ------------------------------
if (newChatBtn) {
  newChatBtn.addEventListener("click", async () => {
    currentChatId = null;
    currentChatNeedsSmartTitle = true;

    if (chatMessages) {
      chatMessages.innerHTML = "";
    }

    showWelcomeMessage();
    highlightActiveChat();
  });
}

// ------------------------------
// Initial load
// ------------------------------
async function init() {
  currentChatId = null;
  currentChatNeedsSmartTitle = false;
  await loadChatList();
  showWelcomeMessage();
  highlightActiveChat();
}

//SUBMIT HANDLER
if (chatForm && chatInput) {
  chatForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const text = chatInput.value.trim();

    // ------------------------------
    // STEP 1: Validation
    // ------------------------------
    const validation = validateMentalHealthInput(text);
    if (!validation.valid) {
      addMessage(validation.message, "bot");
      return;
    }

    // ------------------------------
    // STEP 2: Create chat if needed
    // ------------------------------
    if (!currentChatId) {
      const newId = await createNewChat(text);

      if (!newId) {
        console.error("Chat creation failed");
        return;
      }

      await loadChatList();
      highlightActiveChat();

      // clear welcome message
      if (chatMessages) chatMessages.innerHTML = "";
    }

    // ------------------------------
    // STEP 3: Detect things
    // ------------------------------
    const category = detectConcernType(text);
    const riskLevel = getRiskLevel(text);

    // ------------------------------
    // STEP 4: Show + Save USER message (ONLY ONCE ✅)
    // ------------------------------
    addMessage(text, "user");
    await saveMessage(text, "user");

    chatInput.value = "";
// ------------------------------
// STEP 5: Save Mood (ONLY ONCE ✅)
// ------------------------------
const mood = detectMood(text);
console.log("Mood detected:", mood);

const { data: moodData, error: moodError } = await supabase
  .from("mood_logs")
  .insert([
    {
      user_id: userId,
      chat_id: currentChatId,
      message_text: text,
      mood_label: mood.label,
      mood_score: mood.score,
    },
  ])
  .select();

if (moodError) {
  console.error("❌ Mood insert error:", moodError);
} else {
  console.log("✅ Mood inserted successfully:", moodData);
}

    // ------------------------------
    // STEP 6: Update chat title
    // ------------------------------
    updateChatTitleIfNeeded(text, category).catch(console.error);

    // ------------------------------
    // STEP 7: Simple greeting logic
    // ------------------------------
    const simpleReply = getSimpleGreetingReply(text);
    if (simpleReply) {
      addMessage(simpleReply, "bot");
      await saveMessage(simpleReply, "bot");
      return;
    }

    // ------------------------------
    // STEP 8: Typing indicator
    // ------------------------------
    const typingIndicator = addTypingIndicator();

    try {
      let botReply = "I'm here with you.";

      // ------------------------------
      // STEP 9: Crisis handling
      // ------------------------------
      if (isCrisisMessage(text)) {
        botReply =
          "I'm really sorry you're feeling this way. You are not alone. Please consider reaching out to someone you trust or a helpline immediately.";

        removeTypingIndicator(typingIndicator);
        addMessage(botReply, "bot");
        await saveMessage(botReply, "bot");

        await saveStructuredMessage("therapist_card", { level: "high" });
        addTherapistRecommendation("high");

        return;
      }

      // ------------------------------
      // STEP 10: Emotional opening
      // ------------------------------
      if (isAnyEmotionOpeningMessage(text)) {
        botReply = "Why are you feeling like this?";
      }

      // ------------------------------
      // STEP 11: Main AI response
      // ------------------------------
      else {
        const prompt = `
You are a mental health support assistant.

User message: "${text}"

Respond in a supportive, calm, human way:
- First console the user
- Then gently guide
- Keep it simple and short
`;

        const result = await model.generateContent(prompt);
        const response = await result.response;

        botReply = cleanText(response.text());
      }

      // ------------------------------
      // STEP 12: Show + Save BOT reply
      // ------------------------------
      removeTypingIndicator(typingIndicator);

      addMessage(botReply, "bot");
      await saveMessage(botReply, "bot");

      // ------------------------------
      // STEP 13: Add extra support cards
      // ------------------------------
      if (riskLevel === "medium") {
        await saveStructuredMessage("therapist_card", { level: "medium" });
        addTherapistRecommendation("medium");
      }

      await saveStructuredMessage("breathing_card", { category });
      addBreathingExerciseCard(category);

      await saveStructuredMessage("mood_card", { category });
      addMoodLiftCard(category);

    } catch (error) {
      console.error("Bot error:", error);

      removeTypingIndicator(typingIndicator);

      addMessage("Something went wrong. Please try again.", "bot");
    }
  });
}

// ------------------------------
// Load Dashboard on Page Load
// ------------------------------
window.addEventListener("load", () => {
  loadDailyMood();        // already you added earlier
  loadWeeklyMoodChart();  // new one
});

// ------------------------------
// Weekly Mood Chart
// ------------------------------
async function loadWeeklyMoodChart() {
  const today = new Date();
  const last7Days = new Date();
  last7Days.setDate(today.getDate() - 6);

  const { data, error } = await supabase
    .from("mood_logs")
    .select("mood_label, mood_score, created_at")
    .eq("user_id", userId)
    .gte("created_at", last7Days.toISOString())
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Weekly mood chart error:", error);
    return;
  }

  const dayMap = {};

  data.forEach((item) => {
    const d = new Date(item.created_at);
    const dayName = d.toLocaleDateString("en-US", { weekday: "long" });

    if (!dayMap[dayName]) {
      dayMap[dayName] = [];
    }

    dayMap[dayName].push(item.mood_score);
  });

  const labels = [];
  const values = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(today.getDate() - i);

    const dayName = d.toLocaleDateString("en-US", { weekday: "long" });
    labels.push(dayName);

    if (dayMap[dayName]) {
      const avg =
        dayMap[dayName].reduce((a, b) => a + b, 0) / dayMap[dayName].length;
      values.push(avg.toFixed(2));
    } else {
      values.push(null);
    }
  }

  const canvas = document.getElementById("weeklyMoodChart");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");

  new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Mood Score",
          data: values,
          borderWidth: 2,
          tension: 0.3,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      scales: {
        y: {
          min: 1,
          max: 5,
          ticks: {
            stepSize: 1
          }
        }
      }
    }
  });
}

await init();