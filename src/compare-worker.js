import { parentPort, workerData } from 'node:worker_threads';
import { compare } from './compare.js';
parentPort.postMessage(compare(Buffer.from(workerData.a), Buffer.from(workerData.b)));
