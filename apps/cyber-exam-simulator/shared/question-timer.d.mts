export class QuestionTimer {
  constructor(clock?: () => number);
  setRunning(running: boolean): void;
  get milliseconds(): number;
  reset(): void;
}
