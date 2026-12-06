import { supabase } from "./supabaseClient.js";

const form = document.getElementById("loginForm");
const email = document.getElementById("email");
const password = document.getElementById("password");
const togglePass = document.getElementById("togglePass");
const rememberMe = document.getElementById("rememberMe");
const forgotLink = document.getElementById("forgotLink");

const msg = document.getElementById("msg");
const emailHint = document.getElementById("emailHint");
const passHint = document.getElementById("passHint");

// Forgot Password Modal Elements
const forgotModal = document.getElementById("forgotModal");
const closeModal = document.getElementById("closeModal");
const resetEmail = document.getElementById("resetEmail");
const sendResetBtn = document.getElementById("sendResetBtn");
const resetMessage = document.getElementById("resetMessage");

// Remember Me
const savedEmail = localStorage.getItem("parry_email");
if (savedEmail) {
  email.value = savedEmail;
  rememberMe.checked = true;
}

// Show / Hide password
if (togglePass) {
  togglePass.addEventListener("click", () => {
    const hidden = password.type === "password";
    password.type = hidden ? "text" : "password";
    togglePass.textContent = hidden ? "Hide" : "Show";
  });
}

// EMAIL VALIDATION
function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// PASSWORD VALIDATION
function isValidPassword(value) {
  return /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{6,}$/.test(value);
}

// LOGIN SUBMIT
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  msg.textContent = "";
  emailHint.textContent = "";
  passHint.textContent = "";

  const eVal = email.value.trim().toLowerCase();
  const pVal = password.value.trim();

  // EMAIL CHECK
  if (!eVal) {
    emailHint.textContent = "Please enter your email.";
    return;
  }

  if (!isValidEmail(eVal)) {
    emailHint.textContent =
      "Please enter a valid email address (Example: priya12@gmail.com)";
    return;
  }

  // PASSWORD CHECK
  if (!isValidPassword(pVal)) {
    passHint.textContent =
      "Password must be at least 6 characters with 1 uppercase, 1 number and 1 special character (Example: Pass@123)";
    return;
  }

  // Remember email
  if (rememberMe.checked) {
    localStorage.setItem("parry_email", eVal);
  } else {
    localStorage.removeItem("parry_email");
  }

  // Supabase login
  const { error } = await supabase.auth.signInWithPassword({
    email: eVal,
    password: pVal,
  });

  if (error) {
    msg.style.color = "#ff3b30";
    msg.textContent = error.message;
    return;
  }

  msg.style.color = "green";
  msg.textContent = "Login successful ✅ Redirecting...";

  setTimeout(() => {
    window.location.href = "chat.html";
  }, 900);
});

// OPEN FORGOT PASSWORD MODAL
if (forgotLink) {
  forgotLink.addEventListener("click", (e) => {
    e.preventDefault();

    msg.textContent = "";
    emailHint.textContent = "";
    passHint.textContent = "";
    resetMessage.textContent = "";
    resetMessage.style.color = "green";

    const eVal = email.value.trim().toLowerCase();
    resetEmail.value = eVal;

    forgotModal.classList.remove("hidden");
  });
}

// CLOSE MODAL WITH X
if (closeModal) {
  closeModal.addEventListener("click", () => {
    forgotModal.classList.add("hidden");
    resetMessage.textContent = "";
  });
}

// CLOSE MODAL WHEN CLICKING OUTSIDE
if (forgotModal) {
  forgotModal.addEventListener("click", (e) => {
    if (e.target === forgotModal) {
      forgotModal.classList.add("hidden");
      resetMessage.textContent = "";
    }
  });
}

// SEND RESET EMAIL FROM MODAL
if (sendResetBtn) {
  sendResetBtn.addEventListener("click", async () => {
    resetMessage.textContent = "";

    const eVal = resetEmail.value.trim().toLowerCase();

    if (!eVal) {
      resetMessage.style.color = "#ff3b30";
      resetMessage.textContent = "Please enter your email.";
      return;
    }

    if (!isValidEmail(eVal)) {
      resetMessage.style.color = "#ff3b30";
      resetMessage.textContent =
        "Please enter a valid email address (Example: priya12@gmail.com)";
      return;
    }

    resetMessage.style.color = "#333";
    resetMessage.textContent = "Sending reset email...";

    const { error } = await supabase.auth.resetPasswordForEmail(eVal, {
      redirectTo: "http://127.0.0.1:5500/reset-password.html",
    });

    if (error) {
      resetMessage.style.color = "#ff3b30";
      resetMessage.textContent = error.message;
      return;
    }

    resetMessage.style.color = "green";
    resetMessage.textContent = "Password reset email sent ✅ Check your inbox.";
  });
}