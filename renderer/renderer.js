import { initAvatar } from "./avatar.js";
import { initSpeechBubble } from "./speechBubble.js";
import { playNotification } from "./notifications.js";

initAvatar();
initSpeechBubble();

// Listen for real notifications from the main process monitors
window.companionAPI.onNotify((data) => {
  playNotification(data.tag, data.message);
});
