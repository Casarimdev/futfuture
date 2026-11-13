import type { MemberNameData } from '@futfuture/shared';
import { useCallback, useEffect, useState } from 'react';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import { Button, Card, FrameHeader, Screen, Skeleton, Text } from '../components';
import * as realApi from './api';
import type { NameResult, SelfMember } from './api';
import { MemberNameFields, useMemberNameForm } from './MemberNameForm';

/** O que a tela usa para ler e gravar. O /dev/telas e os testes trocam. */
export interface MyDataApi {
  getMyMember: (schoolId: string, userId: string) => Promise<Result<SelfMember>>;
  setMemberName: (memberId: string, names: MemberNameData) => Promise<NameResult>;
}

const DEFAULT_API: MyDataApi = realApi;

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; member: SelfMember };

interface MyDataViewProps {
  schoolId: string;
  userId: string;
  email: string | null;
  api?: MyDataApi;
}

/** "Meus dados": nome completo e apelido de quem está usando, para qualquer papel. */
export function MyDataView({ schoolId, userId, email, api = DEFAULT_API }: MyDataViewProps) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  const memberId = load.status === 'ready' ? load.member.id : null;
  const form = useMemberNameForm(
    useCallback(
      (names) =>
        memberId
          ? api.setMemberName(memberId, names)
          : Promise.resolve({ data: null, error: '', field: null }),
      [api, memberId],
    ),
    () => setSaved(false),
  );
  const { reset } = form;

  useEffect(() => {
    let active = true;
    void api.getMyMember(schoolId, userId).then((result) => {
      if (!active) return;
      if (result.error !== null) {
        setLoad({ status: 'error', message: result.error });
        return;
      }
      reset({ fullName: result.data.fullName, nickname: result.data.nickname });
      setLoad({ status: 'ready', member: result.data });
    });
    return () => {
      active = false;
    };
  }, [api, schoolId, userId, attempt, reset]);

  async function save() {
    setSaved(false);
    if (await form.submit()) setSaved(true);
  }

  let content;
  if (load.status === 'loading') {
    content = <Skeleton accessibilityLabel="Carregando seus dados" rows={2} />;
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            setAttempt((current) => current + 1);
          }}
        />
      </>
    );
  } else {
    content = (
      <Card hoverable={false} testID="my-data">
        <Text variant="heading" accessibilityRole="header">
          Como você aparece na equipe
        </Text>
        {email ? (
          <Text variant="caption" color="inkMuted">
            {`Você entra com ${email}.`}
          </Text>
        ) : null}
        <MemberNameFields form={form} self onSubmitEditing={() => void save()} />
        <FormMessage message={form.formError} tone="error" />
        <FormMessage message={saved ? 'Salvo.' : null} tone="info" />
        <Button label="Salvar" loading={form.saving} onPress={() => void save()} />
      </Card>
    );
  }

  return (
    <Screen width="form" top={<FrameHeader title="Meus dados" fallbackHref="/inicio" />}>
      {content}
    </Screen>
  );
}
