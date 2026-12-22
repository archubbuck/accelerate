export class QuestionTimer {
  #elapsed = 0;
  #startedAt = null;

  constructor(clock = () => performance.now()) {
    this.clock = clock;
  }

  setRunning(running) {
    if (running && this.#startedAt === null) {
      this.#startedAt = this.clock();
    } else if (!running && this.#startedAt !== null) {
      this.#elapsed += this.clock() - this.#startedAt;
      this.#startedAt = null;
    }
  }

  get milliseconds() {
    const running = this.#startedAt === null ? 0 : this.clock() - this.#startedAt;
    return Math.floor(this.#elapsed + running);
  }

  reset() {
    this.#elapsed = 0;
    this.#startedAt = null;
  }
}
