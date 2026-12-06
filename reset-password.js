import { supabase } from "./supabaseClient.js";

const resetForm = document.getElementById("resetForm");
const newPassword = document.getElementById("newPassword");
const confirmPassword = document.getElementById("confirmPassword");

const toggleNewPass = document.getElementById("toggleNewPass");
const toggleConfirmPass = document.getElementById("toggleConfirmPass");

const newPassHint = document.getElementById("newPassHint");
const confirmPassHint = document.getElementById("confirmPassHint");
const resetMsg = document.getElementById("resetMsg");

// Show / Hide new password
if (toggleNewPass) {
  toggleNewPass.addEventListener("click", () => {
    const hidden = newPassword.type === "password";
    newPassword.type = hidden ? "text" : "password";
    toggleNewPass.textContent = hidden ? "Hide" : "Show";
  });
}

// Show / Hide confirm password
if (toggleConfirmPass) {
  toggleConfirmPass.addEventListener("click", () => {
    const hidden = confirmPassword.type === "password";
    confirmPassword.type = hidden ? "text" : "password";
    toggleConfirmPass.textContent = hidden ? "Hide" : "Show";
  });
}

// PASSWORD VALIDATION
function isValidPassword(value) {
  return /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{6,}$/.test(value);
}

resetForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  resetMsg.textContent = "";
  newPassHint.textContent = "";
  confirmPassHint.textContent = "";

  const newVal = newPassword.value.trim();
  const confirmVal = confirmPassword.value.trim();

  if (!newVal) {
    newPassHint.textContent = "Please enter a new password.";
    return;
  }

  if (!isValidPassword(newVal)) {
    newPassHint.textContent =
      "Password must be at least 6 characters with 1 uppercase, 1 number and 1 special character (Example: Pass@123)";
    return;
  }

  if (!confirmVal) {
    confirmPassHint.textContent = "Please confirm your password.";
    return;
  }

  if (newVal !== confirmVal) {
    confirmPassHint.textContent = "Passwords do not match.";
    return;
  }

  resetMsg.style.color = "#333";
  resetMsg.textContent = "Updating password...";

  const { error } = await supabase.auth.updateUser({
    password: newVal,
  });

  if (error) {
    resetMsg.style.color = "#ff3b30";
    resetMsg.textContent = error.message;
    return;
  }

  resetMsg.style.color = "green";
  resetMsg.textContent = "Password updated successfully ✅ Redirecting to login...";

  setTimeout(() => {
    window.location.href = "login.html";
  }, 1500);
});