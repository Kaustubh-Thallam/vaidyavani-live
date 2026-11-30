import { motion, AnimatePresence } from 'framer-motion';
import { FlagBanner } from './FlagBanner';
import { Button } from './Button';

interface LowConfidenceGateProps {
  fields: string[];
  onConfirmReviewed: () => void;
}

export function LowConfidenceGate({ fields, onConfirmReviewed }: LowConfidenceGateProps) {
  return (
    <AnimatePresence initial={false}>
      {fields.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -6, height: 0 }}
          animate={{ opacity: 1, y: 0, height: 'auto' }}
          exit={{ opacity: 0, y: -6, height: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="overflow-hidden"
        >
          <FlagBanner variant="warning" title="Review AI fields before confirming">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                Low confidence on: <span className="font-medium">{fields.join(', ')}</span>. Please edit or confirm values.
              </span>
              <Button type="button" size="sm" variant="secondary" onClick={onConfirmReviewed}>
                Mark reviewed
              </Button>
            </div>
          </FlagBanner>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
