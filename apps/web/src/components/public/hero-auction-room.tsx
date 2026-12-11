import Image from 'next/image';
import { cn } from '@/lib/utils';
import villa from '../../../public/hero-villa.png';
import styles from './hero-auction-room.module.css';

// Decorative scene for the home hero: an auction room where bidders raise
// numbered paddles and the highest bid climbs. Every position is in scene
// units (em, 1/700 of the scene width), so it scales with its column.

interface Paddle {
  n: string;
  left: number;
  top: number;
  scale: number;
  rotate: number;
  blur: number;
  fog: number;
  /** Which of the five bids in the loop this paddle places. */
  slot?: 0 | 1 | 2 | 3 | 4;
}

interface Row {
  scale: number;
  top: number;
  blur: number;
  fog: number;
  paddles: [number, string, Paddle['slot'], number][];
}

const ROWS: Row[] = [
  {
    scale: 0.19,
    top: 398,
    blur: 1.6,
    fog: 0.5,
    paddles: [
      [30, '41', undefined, 4],
      [120, '9', undefined, -5],
      [212, '31', 2, 3],
      [440, '5', undefined, -4],
      [532, '27', undefined, 5],
      [622, '36', undefined, -2],
    ],
  },
  {
    scale: 0.26,
    top: 446,
    blur: 0.7,
    fog: 0.25,
    paddles: [
      [-4, '16', undefined, -6],
      [124, '7', 0, 4],
      [300, '29', undefined, -2],
      [462, '24', 4, -3],
      [594, '33', undefined, 6],
    ],
  },
  {
    scale: 0.35,
    top: 512,
    blur: 0,
    fog: 0,
    paddles: [
      [40, '2', undefined, 5],
      [196, '12', 1, -4],
      [356, '3', undefined, 3],
      [512, '18', 3, -6],
    ],
  },
];

const PADDLES: Paddle[] = ROWS.flatMap((row) =>
  row.paddles.map(([left, n, slot, rotate]) => ({
    n,
    left,
    top: row.top,
    scale: row.scale,
    rotate,
    blur: row.blur,
    fog: row.fog,
    slot,
  })),
);

const PRICES = ['1.209.000 €', '1.210.000 €', '1.211.000 €', '1.212.000 €', '1.213.000 €'];

export function HeroAuctionRoom() {
  return (
    <div
      className={styles.wrap}
      role="img"
      aria-label="Dražbena dvorana: dražitelji dvigujejo loparje, najvišja ponudba za vilo raste"
    >
      <div className={styles.stage} aria-hidden="true">
        <div className={styles.feather}>
          <div className={styles.glow} />
          <Image
            src={villa}
            alt=""
            priority
            sizes="(min-width: 1024px) 640px, 90vw"
            className={styles.item}
          />
          {PADDLES.map((p) => (
            <div
              key={p.n}
              className={cn(styles.slot, p.slot !== undefined && styles[`s${p.slot}`])}
              style={{
                left: `${p.left}em`,
                top: `${p.top}em`,
                transform: `scale(${p.scale}) rotate(${p.rotate}deg)`,
                filter: p.blur ? `blur(${p.blur}px)` : undefined,
              }}
            >
              <div className={styles.rise}>
                <div className={styles.paddle}>
                  <div className={styles.handle} />
                  <div className={styles.collar} />
                  <div className={styles.edge} />
                  <div className={styles.face}>
                    <span className={styles.number}>{p.n}</span>
                  </div>
                  <div className={styles.fog} style={{ opacity: p.fog }} />
                  <div className={styles.lit}>
                    <span className={styles.number}>{p.n}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className={cn(styles.glass, styles.card)}>
          <div className={styles.cardLabel}>
            Najvišja ponudba
            <span className={styles.bump}>+1.000 €</span>
          </div>
          <div className={cn(styles.price, styles.flash)}>
            {PRICES.map((price, i) => (
              <span key={price} className={styles[`v${i}`]}>
                {price}
              </span>
            ))}
          </div>
        </div>

        <div className={cn(styles.glass, styles.live)}>
          <span className={styles.dot} />
          Dražba v teku
        </div>
      </div>
    </div>
  );
}
