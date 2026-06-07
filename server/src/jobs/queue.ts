export type Job<T = unknown> = {
  name: string;
  payload: T;
};

export class InProcessQueue {
  private jobs: Job[] = [];

  enqueue(job: Job) {
    this.jobs.push(job);
  }

  size() {
    return this.jobs.length;
  }
}
