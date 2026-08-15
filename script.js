/* =========================================================
   1. SUPABASE CONFIGURATION
   ---------------------------------------------------------
   Replace these two values with your own Supabase project's
   URL and public "anon" (publishable) key.
   See the setup guide provided alongside this project for
   exactly where to find them and what to paste here.
   NEVER put your service_role key or database password here.
   ========================================================= */
const SUPABASE_URL = "https://htpmqbucvtkqfjrnvbdi.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_3pyZ6OqZwM9FPc6Lyov9QA_HmXrBcVH";

/* =========================================================
   2. DOM REFERENCES
   ========================================================= */
const invitationScreen = document.getElementById("invitation-screen");
const successScreen = document.getElementById("success-screen");
const rejectedScreen = document.getElementById("rejected-screen");

const safeArea = document.getElementById("safe-area");
const yesBtn = document.getElementById("yes-btn");
const noBtn = document.getElementById("no-btn");
const statusMsg = document.getElementById("status-msg");

const modalOverlay = document.getElementById("modal-overlay");
const modal = document.getElementById("modal");
const modalYesBtn = document.getElementById("modal-yes-btn");
const modalNoBtn = document.getElementById("modal-no-btn");

const backBtnSuccess = document.getElementById("back-btn-success");
const backBtnRejected = document.getElementById("back-btn-rejected");

const teaseMsg = document.getElementById("tease-msg");

const curiousBtn = document.getElementById("curious-btn");
const dateIdeas = document.getElementById("date-ideas");
const dateOptions = document.getElementById("date-options");
const ideaStatus = document.getElementById("idea-status");

const finalDate = document.getElementById("final-date");
const selectedDateLabel = document.getElementById("selected-date-label");

/* =========================================================
   3. STATE
   ========================================================= */
const STORAGE_KEY = "wannisaDateResponse";

const DATE_CHOICE_LABELS = {
  COFFEE: "Coffee ☕",
  LATE_NIGHT_FOOD: "Late-night food 🌙",
  MOVIE: "Movie 🎬",
  SOMEWHERE_NEW: "Somewhere new ❤️",
};

let noClickCount = 0;
let isSubmitting = false;
let hasSubmitted = false;
let lastFocusedBeforeModal = null;

// Identifies *this* response row so the date-choice step can update it
// later without ever granting anonymous UPDATE access to the whole table.
let currentResponseToken = null;
let isSavingDateChoice = false;
let dateChoiceSaved = false;

/* =========================================================
   4. GEOLOCATION (requested only after she taps a button)
   ========================================================= */
function getLocationSafe() {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve({ latitude: null, longitude: null, accuracy: null });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (error) => {
        // PERMISSION_DENIED / POSITION_UNAVAILABLE / TIMEOUT all land here.
        // We never block the experience on this — just log it for us.
        console.warn("Geolocation unavailable:", error.message);
        resolve({ latitude: null, longitude: null, accuracy: null });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

/* =========================================================
   5. SUPABASE SAVE FUNCTION
   ========================================================= */
async function saveResponse(answer) {
  if (answer !== "YES" && answer !== "NO") {
    throw new Error("Invalid answer value.");
  }

  const location = await getLocationSafe();

  // Goes through a SECURITY DEFINER RPC (not a raw table insert) so we can
  // get response_token back without needing any anonymous SELECT policy.
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/submit_response`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      p_answer: answer,
      p_latitude: location.latitude,
      p_longitude: location.longitude,
      p_accuracy: location.accuracy,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Supabase insert failed (${response.status}): ${details}`);
  }

  const token = await response.json().catch(() => null);
  currentResponseToken = typeof token === "string" ? token : null;

  localStorage.setItem(STORAGE_KEY, answer);
}

async function saveDateChoice(dateChoice) {
  if (!currentResponseToken) {
    throw new Error("Missing response token — nothing to update.");
  }

  const location = await getLocationSafe();

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/update_response_date_choice`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      p_response_token: currentResponseToken,
      p_date_choice: dateChoice,
      p_latitude: location.latitude,
      p_longitude: location.longitude,
      p_accuracy: location.accuracy,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Supabase RPC failed (${response.status}): ${details}`);
  }
}

function showError(message) {
  statusMsg.textContent = message;
}

function clearError() {
  statusMsg.textContent = "";
}

/* =========================================================
   6. NO BUTTON BEHAVIOR (playful movement)
   ========================================================= */
function moveNoButtonRandomly() {
  const padding = 12;
  const areaRect = safeArea.getBoundingClientRect();
  const btnRect = noBtn.getBoundingClientRect();

  const maxX = areaRect.width - btnRect.width - padding;
  const maxY = areaRect.height - btnRect.height - padding;

  const randomX = Math.max(padding, Math.random() * Math.max(maxX, padding));
  const randomY = Math.max(padding, Math.random() * Math.max(maxY, padding));

  if (!noBtn.classList.contains("positioned")) {
    // Anchor the button at its current spot first so the very first
    // move animates smoothly instead of jumping.
    noBtn.style.left = `${noBtn.offsetLeft}px`;
    noBtn.style.top = `${noBtn.offsetTop}px`;
    noBtn.classList.add("positioned");
    // Force layout so the browser registers the starting position
    // before we change it, otherwise the transition is skipped.
    void noBtn.offsetWidth;
  }

  noBtn.style.left = `${randomX}px`;
  noBtn.style.top = `${randomY}px`;
}

function showTeaseMessage() {
  // Position the little "nice try" bubble right where NO currently is,
  // before it runs away.
  teaseMsg.style.left = `${noBtn.offsetLeft}px`;
  teaseMsg.style.top = `${noBtn.offsetTop}px`;
  teaseMsg.classList.add("visible");
}

function hideTeaseMessage() {
  teaseMsg.classList.remove("visible");
}

function handleNoAttempt() {
  if (isSubmitting || hasSubmitted) return;

  noClickCount += 1;
  clearError();

  if (noClickCount === 1) {
    // Tease first, then make the button dodge.
    showTeaseMessage();
    window.setTimeout(() => {
      hideTeaseMessage();
      moveNoButtonRandomly();
    }, 550);
  } else {
    moveNoButtonRandomly();
    if (noClickCount >= 2) {
      // Let the button finish its little escape animation before
      // the modal steals the spotlight.
      window.setTimeout(openModal, 450);
    }
  }
}

/* =========================================================
   7. MODAL BEHAVIOR
   ========================================================= */
function openModal() {
  lastFocusedBeforeModal = document.activeElement;
  modalOverlay.classList.remove("hidden");
  modalNoBtn.focus();
  document.addEventListener("keydown", handleModalKeydown);
}

function closeModal() {
  modalOverlay.classList.add("hidden");
  document.removeEventListener("keydown", handleModalKeydown);
  if (lastFocusedBeforeModal) {
    lastFocusedBeforeModal.focus();
  }
}

function handleModalKeydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    closeModal();
    return;
  }

  if (event.key === "Tab") {
    // Simple focus trap between the two modal buttons (DOM order: Nope, Yes).
    const focusable = [modalNoBtn, modalYesBtn];
    const currentIndex = focusable.indexOf(document.activeElement);
    let nextIndex;

    if (event.shiftKey) {
      nextIndex = currentIndex <= 0 ? focusable.length - 1 : currentIndex - 1;
    } else {
      nextIndex = currentIndex === focusable.length - 1 ? 0 : currentIndex + 1;
    }

    event.preventDefault();
    focusable[nextIndex].focus();
  }
}

async function handleModalConfirmReject() {
  // She explicitly confirmed the rejection inside the modal.
  closeModal();
  await submitAnswer("NO", rejectedScreen);
}

function handleModalCancelReject() {
  // She backed out of rejecting — nothing is saved, NO stays playful.
  closeModal();
}

/* =========================================================
   8. YES BEHAVIOR
   ========================================================= */
async function handleYes() {
  await submitAnswer("YES", successScreen);
}

/* =========================================================
   9. RESULT SCREENS / SUBMISSION FLOW
   ========================================================= */
async function submitAnswer(answer, screenToShow) {
  if (isSubmitting || hasSubmitted) return;

  isSubmitting = true;
  yesBtn.disabled = true;
  noBtn.disabled = true;
  clearError();
  showError(answer === "YES" ? "One second... ❤️" : "Okay... let me save that 🥲");

  try {
    await saveResponse(answer);
    hasSubmitted = true;
    clearError();
    if (answer === "YES") {
      document.body.classList.add("mood-warm");
    }
    showScreen(screenToShow);
  } catch (err) {
    console.error("Failed to save response:", err);
    showError("Oops... something went wrong. Try again? ❤️");
    yesBtn.disabled = false;
    noBtn.disabled = false;
  } finally {
    isSubmitting = false;
  }
}

function showScreen(screenToShow) {
  [invitationScreen, successScreen, rejectedScreen].forEach((screen) => {
    screen.classList.add("hidden");
  });
  screenToShow.classList.remove("hidden");
}

function resetToInvitation() {
  // Lets her answer again. The previous answer stays in Supabase —
  // this only clears the local "already answered" convenience flag.
  localStorage.removeItem(STORAGE_KEY);
  hasSubmitted = false;
  isSubmitting = false;
  noClickCount = 0;

  clearError();
  yesBtn.disabled = false;
  noBtn.disabled = false;

  noBtn.classList.remove("positioned");
  noBtn.style.left = "";
  noBtn.style.top = "";
  hideTeaseMessage();

  document.body.classList.remove("mood-warm");
  currentResponseToken = null;
  dateChoiceSaved = false;
  isSavingDateChoice = false;
  resetDateIdeas();

  showScreen(invitationScreen);
}

/* =========================================================
   9b. FIRST-DATE PICKER — now backed by Supabase
   ---------------------------------------------------------
   Saved via a Postgres RPC (see the SQL setup) instead of a
   plain UPDATE, so the anon key can only ever update the one
   response row it just created — never anyone else's.
   ========================================================= */
function resetDateIdeas() {
  dateIdeas.classList.add("hidden");
  curiousBtn.classList.remove("hidden");
  ideaStatus.textContent = "";
  finalDate.classList.add("hidden");
  selectedDateLabel.textContent = "";

  dateOptions.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.remove("selected");
    chip.disabled = false;
    if (chip.dataset.originalLabel) {
      chip.innerHTML = chip.dataset.originalLabel;
    }
  });
}

function handleCuriousClick() {
  dateIdeas.classList.remove("hidden");
  curiousBtn.classList.add("hidden");
}

function showFinalDateScreen(dateChoice) {
  dateIdeas.classList.add("hidden");
  selectedDateLabel.textContent = DATE_CHOICE_LABELS[dateChoice] || "";
  finalDate.classList.remove("hidden");
}

async function handleDateOptionClick(event) {
  const chip = event.target.closest(".chip");
  if (!chip || isSavingDateChoice || dateChoiceSaved) return;

  const dateChoice = chip.dataset.choice;
  if (!DATE_CHOICE_LABELS[dateChoice]) return;

  if (!currentResponseToken) {
    // Most likely she reloaded the page after already answering earlier.
    ideaStatus.textContent = "Let's keep this fresh — hit “Answer again” first ❤️";
    return;
  }

  isSavingDateChoice = true;
  const allChips = dateOptions.querySelectorAll(".chip");
  allChips.forEach((c) => { c.disabled = true; });

  if (!chip.dataset.originalLabel) {
    chip.dataset.originalLabel = chip.innerHTML;
  }
  chip.classList.add("selected");
  chip.textContent = "One second... 📍";

  ideaStatus.textContent = "One tiny thing... 📍";

  try {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    ideaStatus.textContent = "Let me save this moment ❤️";

    await saveDateChoice(dateChoice);

    dateChoiceSaved = true;
    ideaStatus.textContent = "";
    showFinalDateScreen(dateChoice);
  } catch (err) {
    console.error("Failed to save date choice:", err);
    chip.innerHTML = chip.dataset.originalLabel;
    chip.classList.remove("selected");
    allChips.forEach((c) => { c.disabled = false; });
    ideaStatus.textContent = "Oops... something went wrong. Try again? ❤️";
  } finally {
    isSavingDateChoice = false;
  }
}

/* =========================================================
   10. INITIALIZATION
   ========================================================= */
function init() {
  yesBtn.addEventListener("click", handleYes);
  noBtn.addEventListener("click", handleNoAttempt);
  modalYesBtn.addEventListener("click", handleModalConfirmReject);
  modalNoBtn.addEventListener("click", handleModalCancelReject);

  modalOverlay.addEventListener("click", (event) => {
    if (event.target === modalOverlay) {
      handleModalCancelReject();
    }
  });

  backBtnSuccess.addEventListener("click", resetToInvitation);
  backBtnRejected.addEventListener("click", resetToInvitation);

  curiousBtn.addEventListener("click", handleCuriousClick);
  dateOptions.addEventListener("click", handleDateOptionClick);

  // If this browser already submitted a response, skip straight to
  // the matching screen instead of asking again. Supabase remains
  // the source of truth; this is just a local convenience.
  // Note: currentResponseToken only exists for a *live* submission in
  // this page view, so the date picker stays disabled after a reload
  // until she answers again — see handleDateOptionClick above.
  const previousAnswer = localStorage.getItem(STORAGE_KEY);
  if (previousAnswer === "YES") {
    hasSubmitted = true;
    document.body.classList.add("mood-warm");
    showScreen(successScreen);
  } else if (previousAnswer === "NO") {
    hasSubmitted = true;
    showScreen(rejectedScreen);
  }
}

init();
