import type { CalculationBlock } from './block.js';
import { calendar } from './calendar.js';
import { canvas } from './canvas.js';
import { chart } from './chart.js';
import { code } from './code.js';
import { cycle } from './cycle.js';
import { devices } from './devices.js';
import { embed } from './embed.js';
import { funnel } from './funnel.js';
import { icon } from './icon.js';
import { image } from './image.js';
import { logo, mark, pageNumber } from './marks.js';
import { matrix } from './matrix.js';
import { network } from './network.js';
import { picture, portrait, qr } from './picture.js';
import { progress } from './progress.js';
import { ratings } from './ratings.js';
import { schedule } from './schedule.js';
import { table } from './table.js';
import { tree } from './tree.js';

export const blocks: Readonly<Record<string, CalculationBlock>> = {
  calendar,
  canvas,
  chart,
  code,
  cycle,
  devices,
  embed,
  funnel,
  icon,
  image,
  logo,
  mark,
  matrix,
  network,
  pageNumber,
  picture,
  portrait,
  progress,
  qr,
  ratings,
  schedule,
  table,
  tree,
};
