// Item format: stable objective-and-item ID, stem, correct option, three distractors, explanation.
export function buildBank(exam, domains, source) {
  return source.trim().split('\n').map((line, index) => {
    const [key, prompt, answer, first, second, third, explanation] = line.split('|');
    const objective = key.slice(0, -1);
    const correct = index % 4;
    const options = [first, second, third];
    options.splice(correct, 0, answer);
    return {
      id: `${exam}-bank-v1-${key}`,
      objective,
      domain: domains[Number(key.split('.')[0]) - 1],
      prompt,
      options,
      correct,
      explanation
    };
  });
}
