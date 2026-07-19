import { sleep } from "./helpers.js";
import { peek, walkIn, turnAround, walkOff } from "./avatar.js";
import { showBubble, hideBubble } from "./speechBubble.js";

let busy = false;
const queue = [];

export async function playNotification(tag, message) {
  if (busy) {
    queue.push({ tag, message });
    return;
  }

  busy = true;

  await peek();
  await walkIn();

  showBubble(tag, message);

  const holdTime = Math.max(2600, message.length * 55);
  await sleep(holdTime);

  hideBubble();
  await sleep(320);

  await turnAround();
  await walkOff();

  busy = false;

  if (queue.length) {
    const next = queue.shift();
    playNotification(next.tag, next.message);
  }
}
