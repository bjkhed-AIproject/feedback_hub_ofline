import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queryKeys } from '../lib/queryKeys';
import { toast } from '../lib/toast';
import { getErrorMessage } from '../services/api';
import { formService } from '../services/formService';
import type { Form, FormInput, FormListItem, FormListParams } from '../types';

/** What the actions need to know, so both list items and full forms fit. */
export type FormRef = Pick<
  Form & FormListItem,
  'id' | 'public_id' | 'title' | 'status' | 'response_count'
>;

// The largest id a PostgreSQL integer can hold.
const MAX_ID = 2_147_483_647;

/** The `:id` in the URL, or null if it cannot be a form id. */
export const useFormIdParam = (): number | null => {
  const { id = '' } = useParams();
  const formId = /^\d+$/.test(id) ? Number(id) : 0;
  return formId > 0 && formId <= MAX_ID ? formId : null;
};

// ---------- Queries ----------

export const useFormList = (params: FormListParams = {}) =>
  useQuery({
    queryKey: queryKeys.forms.list(params),
    queryFn: () => formService.list(params),
    placeholderData: keepPreviousData,
  });

interface UseFormOptions {
  enabled?: boolean;
  /** Ask the server even if a recent copy is cached. */
  alwaysRefetch?: boolean;
}

/** One form with its questions. A null id never calls the API. */
export const useForm = (
  formId: number | null,
  { enabled = true, alwaysRefetch = false }: UseFormOptions = {},
) =>
  useQuery({
    queryKey: queryKeys.forms.detail(formId ?? 0),
    queryFn: () => formService.get(formId ?? 0),
    enabled: enabled && formId !== null,
    refetchOnMount: alwaysRefetch ? 'always' : true,
  });

// ---------- Mutations ----------

/** `list()` has empty params, which matches the lists with any filter or page. */
const refreshLists = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: queryKeys.forms.list() });

const refreshStatus = (queryClient: QueryClient, form: FormRef) => {
  void refreshLists(queryClient);
  void queryClient.invalidateQueries({ queryKey: queryKeys.publicForm(form.public_id) });
  // Awaited by the mutation, so its button stays busy until the new status is shown.
  return queryClient.invalidateQueries({ queryKey: queryKeys.forms.detail(form.id) });
};

/** Errors are left to the caller, which shows them next to the fields. */
export const useCreateForm = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: formService.create,
    onSuccess: (form) => {
      queryClient.setQueryData(queryKeys.forms.detail(form.id), form);
      void refreshLists(queryClient);
    },
  });
};

/** Errors are left to the caller, which shows them next to the fields. */
export const useUpdateForm = (formId: number) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FormInput) => formService.update(formId, input),
    onSuccess: async (form) => {
      const detailKey = queryKeys.forms.detail(formId);
      // An older answer still on its way must not replace the saved form.
      await queryClient.cancelQueries({ queryKey: detailKey });
      queryClient.setQueryData(detailKey, form);
      void refreshLists(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.publicForm(form.public_id) });
      // These contain the form title and question labels.
      void queryClient.invalidateQueries({ queryKey: queryKeys.responses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    },
  });
};

export const usePublishForm = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormRef) => formService.publish(form.id),
    onSuccess: (_, form) => {
      toast.success('Form published', `"${form.title}" now accepts responses.`);
      return refreshStatus(queryClient, form);
    },
    onError: (error) => toast.error('Could not publish the form', getErrorMessage(error)),
  });
};

export const useCloseForm = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormRef) => formService.close(form.id),
    onSuccess: (_, form) => {
      toast.success('Form closed', `"${form.title}" no longer accepts responses.`);
      return refreshStatus(queryClient, form);
    },
    onError: (error) => toast.error('Could not close the form', getErrorMessage(error)),
  });
};

export const useDuplicateForm = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormRef) => formService.duplicate(form.id),
    onSuccess: (copy) => {
      toast.success('Form duplicated', 'You are now editing the copy, which is a draft.');
      queryClient.setQueryData(queryKeys.forms.detail(copy.id), copy);
      void refreshLists(queryClient);
    },
    onError: (error) => toast.error('Could not duplicate the form', getErrorMessage(error)),
  });
};

export const useDeleteForm = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: FormRef) => formService.remove(form.id),
    onSuccess: (_, form) => {
      toast.success('Form deleted', `"${form.title}" and its data are gone.`);
      // Only marked as outdated: the detail page may still be open and would ask for a form
      // that no longer exists.
      for (const queryKey of [
        queryKeys.forms.detail(form.id),
        queryKeys.qrCodes.list(form.id),
        queryKeys.responses.all,
        queryKeys.publicForm(form.public_id),
      ]) {
        void queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
      }
      void refreshLists(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    },
    onError: (error) => toast.error('Could not delete the form', getErrorMessage(error)),
  });
};
