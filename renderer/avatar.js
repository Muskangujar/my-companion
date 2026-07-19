import { sleep } from "./helpers.js";

let companionWrap, frontVideo, backImage;

export function initAvatar() {
  companionWrap = document.getElementById("companionWrap");
  frontVideo = document.getElementById("avatarFront");
  backImage = document.getElementById("avatarBack");

  // Start with both paused/hidden
  frontVideo.pause();
  frontVideo.currentTime = 0;
  backImage.classList.add("hidden");
}

// Short pause before she appears.
export async function peek() {
  await sleep(400);
}

// Slide in — play the front WebM video.
export async function walkIn() {
  frontVideo.classList.remove("hidden");
  backImage.classList.add("hidden");

  frontVideo.currentTime = 0;
  frontVideo.play();

  companionWrap.classList.add("visible");
  await sleep(750);
}

// Swap to the static back PNG image.
export async function turnAround() {
  backImage.classList.remove("hidden");
  
  // Brief crossfade overlap
  await sleep(150);

  frontVideo.classList.add("hidden");
  frontVideo.pause();

  await sleep(200);
}

// Slide off screen while showing the back image.
export async function walkOff() {
  companionWrap.classList.remove("visible");
  await sleep(750);

  backImage.classList.add("hidden");
  frontVideo.classList.remove("hidden");
  frontVideo.pause();
  frontVideo.currentTime = 0;
}
