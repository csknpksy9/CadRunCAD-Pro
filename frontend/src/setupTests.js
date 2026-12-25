// The browser that jest imitates lacks these; every real one has them and jsPDF uses them.
import { TextDecoder, TextEncoder } from "util";
Object.assign(global, { TextDecoder, TextEncoder });
