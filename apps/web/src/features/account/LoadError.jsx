import { Button } from '@/components/ui/button';
import { FormAlert } from '@/features/auth/FormAlert';

export function LoadError({ error, onRetry }) {
  return (
    <FormAlert>
      <p>{error.message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Thử lại
      </Button>
    </FormAlert>
  );
}
