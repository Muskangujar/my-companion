let bubble, bubbleTag, bubbleText;

export function initSpeechBubble() {
  bubble = document.getElementById("bubble");
  bubbleTag = document.getElementById("bubbleTag");
  bubbleText = document.getElementById("bubbleText");
}

export function showBubble(tag, text) {
  bubbleTag.textContent = tag;
  bubbleText.textContent = text;
  bubble.classList.add("show");
}

export function hideBubble() {
  bubble.classList.remove("show");
}
