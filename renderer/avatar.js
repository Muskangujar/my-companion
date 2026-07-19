import { sleep } from "./helpers.js";

let companionWrap;

export function initAvatar() {
  companionWrap = document.getElementById("companionWrap");
}

// Short pause before the avatar appears.
export async function peek() {
  await sleep(650);
}

// Slide in, front view, walking bob.
export async function walkIn() {
  companionWrap.classList.remove("turned");
  companionWrap.classList.add("walking");
  companionWrap.classList.add("visible");
  await sleep(750);
  companionWrap.classList.remove("walking");
}

export async function turnAround() {
  companionWrap.classList.add("turned");
  await sleep(340);
}

export async function walkOff() {
  companionWrap.classList.add("walking");
  companionWrap.classList.remove("visible");
  await sleep(750);
  companionWrap.classList.remove("walking");
}
