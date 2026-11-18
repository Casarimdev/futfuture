import { SCHOOL_BRAND_MESSAGES, schoolLogoPath, type SchoolLogoType } from '@futfuture/shared';
import * as Crypto from 'expo-crypto';
import type { Result } from '../classGroups/api';
import { supabase } from '../lib/supabase';

// Configurações da escola (tarefa 17, bloco 4): cor e escudo da página dos pais. Tudo com o
// token do usuário: o RLS de `schools` (só o owner atualiza) e do Storage (bucket school-logos,
// pasta da escola; membros leem, só o owner grava e apaga) decide.

export const SCHOOL_LOGO_BUCKET = 'school-logos';
/** Endereço assinado da prévia do escudo (o mesmo tempo da página dos pais). */
const LOGO_URL_SECONDS = 10 * 60;

export interface SchoolBrand {
  brandColor: string | null;
  logoPath: string | null;
  /** Endereço assinado para mostrar o escudo; `null` sem escudo ou se não deu para assinar. */
  logoUrl: string | null;
}

export interface SchoolSettingsApi {
  getSchoolBrand: (schoolId: string) => Promise<Result<SchoolBrand>>;
  saveSchoolColor: (schoolId: string, color: string | null) => Promise<Result<null>>;
  /** Grava o arquivo novo, aponta o `logo_path` para ele e só então apaga o antigo. */
  uploadSchoolLogo: (
    schoolId: string,
    file: { bytes: Uint8Array; type: SchoolLogoType },
    previousPath: string | null,
  ) => Promise<Result<SchoolBrand>>;
  removeSchoolLogo: (schoolId: string, previousPath: string) => Promise<Result<null>>;
}

interface DbErrorLike {
  code?: string;
  statusCode?: string | number;
}

function messageFor(error: DbErrorLike | null, status?: number): string {
  if (status === 0) return SCHOOL_BRAND_MESSAGES.network;
  const statusCode = String(error?.statusCode ?? status ?? '');
  if (error?.code === '42501' || statusCode === '401' || statusCode === '403') {
    return SCHOOL_BRAND_MESSAGES.forbidden;
  }
  if (statusCode === '413') return SCHOOL_BRAND_MESSAGES.logoTooLarge;
  if (statusCode === '415') return SCHOOL_BRAND_MESSAGES.logoType;
  return SCHOOL_BRAND_MESSAGES.unknown;
}

async function signedLogoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(SCHOOL_LOGO_BUCKET)
    .createSignedUrl(path, LOGO_URL_SECONDS);
  return error || !data ? null : data.signedUrl;
}

export const schoolSettingsApi: SchoolSettingsApi = {
  async getSchoolBrand(schoolId) {
    const { data, error, status } = await supabase
      .from('schools')
      .select('brand_color, logo_path')
      .eq('id', schoolId)
      .single();
    if (error) return { data: null, error: messageFor(error, status) };
    const row = data as { brand_color: string | null; logo_path: string | null };
    return {
      data: {
        brandColor: row.brand_color,
        logoPath: row.logo_path,
        logoUrl: await signedLogoUrl(row.logo_path),
      },
      error: null,
    };
  },

  async saveSchoolColor(schoolId, color) {
    const { error, status } = await supabase
      .from('schools')
      .update({ brand_color: color })
      .eq('id', schoolId)
      .select('id')
      .single();
    if (error) return { data: null, error: messageFor(error, status) };
    return { data: null, error: null };
  },

  async uploadSchoolLogo(schoolId, file, previousPath) {
    const path = schoolLogoPath(schoolId, Crypto.randomUUID(), file.type);
    const uploaded = await supabase.storage
      .from(SCHOOL_LOGO_BUCKET)
      .upload(path, file.bytes, { contentType: file.type, upsert: false });
    if (uploaded.error) {
      return { data: null, error: messageFor(uploaded.error as DbErrorLike) };
    }
    const saved = await supabase
      .from('schools')
      .update({ logo_path: path })
      .eq('id', schoolId)
      .select('id')
      .single();
    if (saved.error) {
      // O arquivo novo fica sem uso: tira para não sobrar no Storage.
      await supabase.storage.from(SCHOOL_LOGO_BUCKET).remove([path]);
      return { data: null, error: messageFor(saved.error, saved.status) };
    }
    // O antigo sai só depois: a página dos pais nunca aponta para arquivo apagado. Se não der
    // para apagar, fica sobrando (sem uso); o escudo novo já vale.
    if (previousPath && previousPath !== path) {
      await supabase.storage.from(SCHOOL_LOGO_BUCKET).remove([previousPath]);
    }
    return {
      data: { brandColor: null, logoPath: path, logoUrl: await signedLogoUrl(path) },
      error: null,
    };
  },

  async removeSchoolLogo(schoolId, previousPath) {
    const saved = await supabase
      .from('schools')
      .update({ logo_path: null })
      .eq('id', schoolId)
      .select('id')
      .single();
    if (saved.error) return { data: null, error: messageFor(saved.error, saved.status) };
    await supabase.storage.from(SCHOOL_LOGO_BUCKET).remove([previousPath]);
    return { data: null, error: null };
  },
};
