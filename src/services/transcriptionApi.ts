import { API_BASE_URL } from '../config/api';

export type CreateSessionResponse = {
  job_uuid: string;
  status: string;
  created_at: string;
  owner: {
    username: string;
  };
};

export type SessionStatusResponse = {
  job_uuid: string;
  source_type: string;
  status: string;
  storage_backend: string;
  total_chunks: number;
  received_chunks: number;
  chunk_count: number;
  final_segment_count: number;
  latest_partial_transcript: string | null;
  merged_transcript: string | null;
  created_at: string;
  updated_at: string;
  chunk_sequence: {
    uploaded_indexes: number[];
    next_expected_chunk_index: number;
    missing_chunk_indexes: number[];
    is_chunk_sequence_contiguous: boolean;
    is_chunk_sequence_complete: boolean;
  };
};

export type TranscriptResponse = {
  job_uuid: string;
  status: string;
  latest_partial_transcript: string | null;
  merged_transcript: string | null;
  demo_summary: string;
  clinical_summary: {
    summary: string;
    bullets: string[];
  };
  job_metrics: {
    first_chunk_received_at: string | null;
    first_partial_latency_ms: number | null;
    final_latency_ms: number | null;
    mean_chunk_latency_ms: number | null;
    wer: number | null;
  } | null;
  segments: Array<{
    segment_index: number;
    transcript_text: string;
    speaker_label: string | null;
    language_code: string | null;
    confidence_score: number | null;
    is_final: boolean;
    start_ms: number | null;
    end_ms: number | null;
    created_at: string | null;
  }>;
  segment_count: number;
};

export async function createSession(username: string) {
  const res = await fetch(`${API_BASE_URL}/transcriptions/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      username,
      source_type: 'live_recording',
      original_filename: 'live_session.m4a',
      language_hint: 'ar',
    }),
  });

  if (!res.ok) {
    throw new Error(`createSession failed: ${res.status} ${await res.text()}`);
  }

  return (await res.json()) as CreateSessionResponse;
}

export async function uploadChunk(params: {
  jobUuid: string;
  chunkIndex: number;
  startMs: number;
  endMs: number;
  fileUri: string;
}) {
  const { jobUuid, chunkIndex, startMs, endMs, fileUri } = params;

  const formData = new FormData();
  formData.append('chunk_index', String(chunkIndex));
  formData.append('start_ms', String(startMs));
  formData.append('end_ms', String(endMs));

  formData.append(
    'file',
    {
      uri: fileUri,
      name: `chunk_${String(chunkIndex).padStart(4, '0')}.m4a`,
      type: 'audio/mp4',
    } as any
  );

  const res = await fetch(
    `${API_BASE_URL}/transcriptions/sessions/${jobUuid}/chunks`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    throw new Error(`uploadChunk failed: ${res.status} ${await res.text()}`);
  }

  return await res.json();
}

export async function completeSession(jobUuid: string, totalChunks: number) {
  const res = await fetch(
    `${API_BASE_URL}/transcriptions/sessions/${jobUuid}/complete`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        total_chunks: totalChunks,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`completeSession failed: ${res.status} ${await res.text()}`);
  }

  return await res.json();
}

export async function processSession(jobUuid: string) {
  const res = await fetch(
    `${API_BASE_URL}/transcriptions/sessions/${jobUuid}/process`,
    {
      method: 'POST',
    }
  );

  if (!res.ok) {
    throw new Error(`processSession failed: ${res.status} ${await res.text()}`);
  }

  return await res.json();
}

export async function getSessionStatus(jobUuid: string) {
  const res = await fetch(`${API_BASE_URL}/transcriptions/sessions/${jobUuid}`);

  if (!res.ok) {
    throw new Error(`getSessionStatus failed: ${res.status} ${await res.text()}`);
  }

  return (await res.json()) as SessionStatusResponse;
}

export async function getTranscript(jobUuid: string) {
  const res = await fetch(
    `${API_BASE_URL}/transcriptions/sessions/${jobUuid}/transcript`
  );

  if (!res.ok) {
    throw new Error(`getTranscript failed: ${res.status} ${await res.text()}`);
  }

  return (await res.json()) as TranscriptResponse;
}