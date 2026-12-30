import { Colors, Font } from '@/theme';

// Draws the year as a picture in the browser, then shares it, or saves it where a browser can't share files.

export const CAN_DRAW = true;

const [WIDTH, HEIGHT, EDGE] = [1080, 1350, 90];

function wrap(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (pen.measureText(longer).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}

/** The two o's in "loo". See components/ui/Eyes.tsx. */
function eyes(pen: CanvasRenderingContext2D, x: number, y: number, size: number) {
  pen.strokeStyle = pen.fillStyle = Colors.tint;
  pen.lineWidth = size * 0.19;
  for (const left of [x, x + size * 1.08]) {
    pen.beginPath();
    pen.arc(left + size / 2, y + size / 2, size * 0.405, 0, Math.PI * 2);
    pen.stroke();
    pen.beginPath();
    pen.arc(left + size * 0.56, y + size * 0.52, size * 0.15, 0, Math.PI * 2);
    pen.fill();
  }
}

async function draw(title: string, lines: string[]): Promise<Blob> {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('No canvas');
  pen.fillStyle = Colors.primary;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  eyes(pen, EDGE, EDGE, 150);

  pen.textBaseline = 'top';
  pen.fillStyle = Colors.onPrimary;
  pen.font = `112px ${Font.bold}`;
  let y = EDGE + 230;
  for (const line of wrap(pen, title, WIDTH - EDGE * 2)) {
    pen.fillText(line, EDGE, y);
    y += 116;
  }
  y += 40;
  const bottom = HEIGHT - EDGE - 70;
  const written = (size: number) => {
    pen.font = `${size}px ${Font.semibold}`;
    return lines.map((line) => wrap(pen, line, WIDTH - EDGE * 2));
  };
  // Everything picked has to fit, so the words shrink until it does.
  let size = 52;
  const height = (rows: string[][]) => rows.reduce((sum, row) => sum + row.length * size * 1.2 + size * 0.45, 0);
  let rows = written(size);
  while (size > 24 && y + height(rows) > bottom) rows = written((size -= 2));
  pen.fillStyle = Colors.onPrimarySoft;
  for (const row of rows) {
    for (const line of row) {
      pen.fillText(line, EDGE, y);
      y += size * 1.2;
    }
    y += size * 0.45;
  }
  pen.fillStyle = Colors.onPrimary;
  pen.font = `44px ${Font.bold}`;
  pen.fillText('The Loo', EDGE, HEIGHT - EDGE - 44);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/png'));
}

export async function shareImage(title: string, lines: string[]): Promise<'shared' | 'saved' | 'stopped'> {
  const file = new File([await draw(title, lines)], 'my-year.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      // They changed their mind. Anything else falls back to saving it.
      if ((error as Error).name === 'AbortError') return 'stopped';
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
