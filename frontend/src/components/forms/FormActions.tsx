import { Button, Flex, IconButton } from '@chakra-ui/react';
import { useState } from 'react';
import { LuCirclePlay, LuCircleStop, LuCopy, LuPencil, LuTrash2 } from 'react-icons/lu';
import { Link, useNavigate } from 'react-router-dom';
import {
  useCloseForm,
  useDuplicateForm,
  usePublishForm,
  type FormRef,
} from '../../hooks/useForms';
import { DeleteFormDialog } from './DeleteFormDialog';

export interface FormActionsProps {
  form: FormRef;
  onDeleted?: () => void;
}

/** Edit, publish or close, duplicate and delete. Used by the form cards and the detail page. */
export function FormActions({ form, onDeleted }: FormActionsProps) {
  const navigate = useNavigate();
  const publish = usePublishForm();
  const close = useCloseForm();
  const duplicate = useDuplicateForm();
  const [isDeleting, setIsDeleting] = useState(false);
  const isPublished = form.status === 'published';
  const isBusy = publish.isPending || close.isPending || duplicate.isPending;

  return (
    <Flex gap="1.5" wrap="wrap" align="center">
      <Button asChild size="sm" px="3" variant="outline">
        <Link to={`/forms/${form.id}/edit`} aria-label={`Edit ${form.title}`}>
          <LuPencil aria-hidden /> Edit
        </Link>
      </Button>
      <Button
        size="sm"
        px="3"
        variant={isPublished ? 'outline' : 'solid'}
        loading={publish.isPending || close.isPending}
        disabled={isBusy}
        aria-label={`${isPublished ? 'Close' : 'Publish'} ${form.title}`}
        onClick={() => (isPublished ? close : publish).mutate(form)}
      >
        {isPublished ? <LuCircleStop aria-hidden /> : <LuCirclePlay aria-hidden />}
        {isPublished ? 'Close' : 'Publish'}
      </Button>
      <IconButton
        size="sm"
        variant="ghost"
        loading={duplicate.isPending}
        disabled={isBusy}
        aria-label={`Duplicate ${form.title}`}
        title="Duplicate"
        onClick={() =>
          duplicate.mutate(form, { onSuccess: (copy) => navigate(`/forms/${copy.id}/edit`) })
        }
      >
        <LuCopy />
      </IconButton>
      <IconButton
        size="sm"
        variant="ghost"
        colorPalette="red"
        color="red.fg"
        disabled={isBusy}
        aria-label={`Delete ${form.title}`}
        title="Delete"
        onClick={() => setIsDeleting(true)}
      >
        <LuTrash2 />
      </IconButton>
      {isDeleting && (
        <DeleteFormDialog
          form={form}
          onClose={() => setIsDeleting(false)}
          onDeleted={onDeleted}
        />
      )}
    </Flex>
  );
}
