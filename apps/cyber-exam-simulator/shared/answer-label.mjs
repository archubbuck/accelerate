export function answerLabel(index) {
  let position = index + 1;
  let label = '';
  while (position > 0) {
    position--;
    label = String.fromCharCode(65 + position % 26) + label;
    position = Math.floor(position / 26);
  }
  return label;
}
