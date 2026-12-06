import { supabase } from "./supabaseClient.js";

const signupForm = document.getElementById("signupForm");
const msg = document.getElementById("msg");

const fullName = document.getElementById("fullName");
const email = document.getElementById("email");
const password = document.getElementById("password");

const togglePass = document.getElementById("togglePass");
const passHint = document.getElementById("passHint");
const emailHint = document.getElementById("emailHint");

// Show / Hide Password
togglePass.addEventListener("click", () => {
  const isHidden = password.type === "password";
  password.type = isHidden ? "text" : "password";
  togglePass.textContent = isHidden ? "Hide" : "Show";
});

// Email validation
// Normal email format only
function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// Password validation
// Min 6 chars + 1 uppercase + 1 number + 1 special character
function isValidPassword(value) {
  return /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{6,}$/.test(value);
}

// Live email hint
email.addEventListener("input", () => {
  const emailVal = email.value.trim();

  if (emailVal.length > 0 && !isValidEmail(emailVal)) {
    emailHint.textContent =
      "Please enter a valid email address (Example: priya12@gmail.com)";
  } else {
    emailHint.textContent = "";
  }
});

// Live password hint
password.addEventListener("input", () => {
  const passVal = password.value;

  if (passVal.length > 0 && !isValidPassword(passVal)) {
    passHint.textContent =
      "Password must be at least 6 characters and include 1 uppercase, 1 number, and 1 special character (Example: Pass@123)";
  } else {
    passHint.textContent = "";
  }
});

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const nameVal = fullName.value.trim();
  const emailVal = email.value.trim().toLowerCase();
  const passVal = password.value;

  // Reset messages
  msg.textContent = "";
  emailHint.textContent = "";
  passHint.textContent = "";

  // Full name check
  if (!nameVal) {
    return showMsg("❌ Please enter your full name.");
  }

  // Email check
  if (!emailVal) {
    emailHint.textContent = "Please enter your email.";
    return;
  }

  if (!isValidEmail(emailVal)) {
    emailHint.textContent =
      "Please enter a valid email address (Example: priya12@gmail.com)";
    return;
  }

  // Password check
  if (!isValidPassword(passVal)) {
    passHint.textContent =
      "Password must be at least 6 characters and include 1 uppercase, 1 number, and 1 special character (Example: Pass@123)";
    return;
  }

  showMsg("⏳ Creating account...");

  const { error } = await supabase.auth.signUp({
    email: emailVal,
    password: passVal,
    options: {
      data: {
        full_name: nameVal,
      },
    },
  });

  if (error) {
    showMsg("❌ " + error.message);
    return;
  }

  showMsg("✅ Account created! Check your email (if confirmation is enabled). Redirecting...");

  setTimeout(() => {
    window.location.href = "login.html";
  }, 1200);
});

function showMsg(text) {
  msg.textContent = text;
}