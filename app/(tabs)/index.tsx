import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import React, { useRef, useState } from 'react';
import {
  Button,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  completeSession,
  createSession,
  getSessionStatus,
  getTranscript,
  processSession,
  uploadChunk,
} from '../../src/services/transcriptionApi';

const CHUNK_MS = 5000;

export default function HomeScreen() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [username, setUsername] = useState('yuxiao');
  const [jobUuid, setJobUuid] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState('idle');
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcriptText, setTranscriptText] = useState('');
  const [demoSummary, setDemoSummary] = useState('');
  const [logs, setLogs] = useState<string[]>([]);

  const runningRef = useRef(false);
  const chunkIndexRef = useRef(0);
  const sessionStartRef = useRef(0);

  const appendLog = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [`[${time}] ${msg}`, ...prev]);
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const ensurePermissions = async () => {
    const status = await AudioModule.requestRecordingPermissionsAsync();
    if (!status.granted) {
      throw new Error('Microphone permission denied');
    }

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
    });
  };

  const waitUntilChunkEndsOrStop = async (limitMs: number) => {
    const start = Date.now();
    while (Date.now() - start < limitMs) {
      if (!runningRef.current) {
        break;
      }
      await sleep(200);
    }
  };

  const recordLoop = async (uuid: string) => {
    while (runningRef.current) {
      const chunkIndex = chunkIndexRef.current;
      const startMs = Date.now() - sessionStartRef.current;

      appendLog(`chunk ${chunkIndex}: prepare`);
      await recorder.prepareToRecordAsync();

      appendLog(`chunk ${chunkIndex}: record start`);
      recorder.record();

      await waitUntilChunkEndsOrStop(CHUNK_MS);

      await recorder.stop();

      const endMs = Date.now() - sessionStartRef.current;
      const fileUri = recorder.uri;

      if (!fileUri) {
        throw new Error(`chunk ${chunkIndex}: no recorder uri`);
      }

      if (endMs <= startMs) {
        appendLog(`chunk ${chunkIndex}: skipped because duration <= 0`);
        continue;
      }

      appendLog(`chunk ${chunkIndex}: uploading ${startMs} -> ${endMs}`);

      await uploadChunk({
        jobUuid: uuid,
        chunkIndex,
        startMs,
        endMs,
        fileUri,
      });

      appendLog(`chunk ${chunkIndex}: upload success`);
      chunkIndexRef.current += 1;
    }
  };

  const finalizeSession = async (uuid: string) => {
    const totalChunks = chunkIndexRef.current;

    if (totalChunks <= 0) {
      appendLog('no chunk uploaded, skip complete/process');
      setSessionStatus('idle');
      return;
    }

    appendLog(`complete session: total_chunks=${totalChunks}`);
    const completeRes = await completeSession(uuid, totalChunks);
    setSessionStatus(completeRes.status);

    appendLog('process session');
    setIsProcessing(true);
    const processRes = await processSession(uuid);
    appendLog(`process done: status=${processRes.status}`);
    setSessionStatus(processRes.status);

    appendLog('fetch transcript');
    const transcriptRes = await getTranscript(uuid);

    setTranscriptText(
      transcriptRes.merged_transcript ||
        transcriptRes.latest_partial_transcript ||
        ''
    );
    setDemoSummary(transcriptRes.demo_summary || '');

    appendLog(`transcript fetched, segments=${transcriptRes.segment_count}`);
    setIsProcessing(false);
  };

  const handleStart = async () => {
    try {
      if (isRecording) return;

      appendLog('requesting permissions');
      await ensurePermissions();

      appendLog('creating session');
      const session = await createSession(username);

      setJobUuid(session.job_uuid);
      setSessionStatus(session.status);
      setTranscriptText('');
      setDemoSummary('');
      chunkIndexRef.current = 0;
      sessionStartRef.current = Date.now();

      runningRef.current = true;
      setIsRecording(true);

      appendLog(`session created: ${session.job_uuid}`);

      try {
        await recordLoop(session.job_uuid);
      } finally {
        setIsRecording(false);
        await finalizeSession(session.job_uuid);
      }
    } catch (error: any) {
      appendLog(`start failed: ${error.message}`);
      setSessionStatus('error');
      setIsRecording(false);
      setIsProcessing(false);
      runningRef.current = false;
    }
  };

  const handleStop = () => {
    appendLog('stop requested');
    runningRef.current = false;
  };

  const handleRefresh = async () => {
    try {
      if (!jobUuid) return;

      appendLog('refresh status');
      const statusRes = await getSessionStatus(jobUuid);
      setSessionStatus(statusRes.status);

      appendLog('refresh transcript');
      const transcriptRes = await getTranscript(jobUuid);

      setTranscriptText(
        transcriptRes.merged_transcript ||
          transcriptRes.latest_partial_transcript ||
          ''
      );
      setDemoSummary(transcriptRes.demo_summary || '');
    } catch (error: any) {
      appendLog(`refresh failed: ${error.message}`);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>TRIBOT Frontend Demo</Text>

        <Text style={styles.label}>Username</Text>
        <TextInput
          style={styles.input}
          value={username}
          onChangeText={setUsername}
          placeholder="Enter username"
        />

        <View style={styles.buttonGroup}>
          <Button
            title="Start Recording"
            onPress={handleStart}
            disabled={isRecording || isProcessing}
          />
          <Button
            title="Stop Recording"
            onPress={handleStop}
            disabled={!isRecording}
          />
          <Button
            title="Refresh Transcript"
            onPress={handleRefresh}
            disabled={!jobUuid}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Session</Text>
          <Text>jobUuid: {jobUuid ?? '-'}</Text>
          <Text>status: {sessionStatus}</Text>
          <Text>uploaded chunks: {chunkIndexRef.current}</Text>
          <Text>isRecording: {isRecording ? 'yes' : 'no'}</Text>
          <Text>isProcessing: {isProcessing ? 'yes' : 'no'}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Transcript</Text>
          <Text>{transcriptText || 'No transcript yet'}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Demo Summary</Text>
          <Text>{demoSummary || 'No summary yet'}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Logs</Text>
          {logs.map((log, index) => (
            <Text key={index} style={styles.logText}>
              {log}
            </Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: 20,
    gap: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
  },
  buttonGroup: {
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 14,
    gap: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  logText: {
    fontSize: 12,
    marginBottom: 4,
  },
});