'use client';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

/** set once the first page has mounted; later pages are client-side navigations */
let navigated = false;

/**
 * Genie-style page entrance: pages rise and unfold from the dock when you move between them.
 * The first page of a visit shows straight away: it arrives ready from the server, and hiding it
 * until the scripts run would delay the first meaningful paint. No blur: blurring a whole page
 * every frame is expensive to draw.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [rise] = useState(() => navigated);
  useEffect(() => {
    navigated = true;
  }, []);
  return (
    <motion.div
      initial={rise ? (reduce ? { opacity: 0 } : { opacity: 0, y: 48, scaleX: 0.9, scaleY: 0.84 }) : false}
      animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1 }}
      transition={{ type: 'spring', stiffness: 220, damping: 26, mass: 0.9 }}
      style={{ transformOrigin: '50% 100%' }}
    >
      {children}
    </motion.div>
  );
}
