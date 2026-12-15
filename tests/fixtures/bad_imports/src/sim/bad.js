// Deliberate violations: proves that check_imports fails (negative test).
import { Mesh } from 'three';
import { draw } from '../render/draw.js';
// import { ok } from '../ui/commented-out.js';  <- must NOT be reported
export const x = [Mesh, draw];
