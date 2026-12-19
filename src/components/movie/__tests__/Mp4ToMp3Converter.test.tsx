import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Mp4ToMp3Converter from '../Mp4ToMp3Converter';

const ffmpegMocks = vi.hoisted(() => {
  const writeFile = vi.fn();
  const exec = vi.fn();
  const readFile = vi.fn();
  const getFFmpeg = vi.fn(async () => ({ writeFile, exec, readFile, on: vi.fn(), off: vi.fn() }));
  return { writeFile, exec, readFile, getFFmpeg };
});

vi.mock('../../../lib/ffmpeg', () => ({
  getFFmpeg: ffmpegMocks.getFFmpeg,
}));

describe('Mp4ToMp3Converter', () => {
  beforeEach(() => {
    ffmpegMocks.writeFile.mockReset();
    ffmpegMocks.exec.mockReset();
    ffmpegMocks.readFile.mockReset();
    ffmpegMocks.getFFmpeg.mockClear();
    ffmpegMocks.readFile.mockResolvedValue(new Uint8Array([1, 2, 3]));

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:audio'),
      revokeObjectURL: vi.fn(),
    });
  });

  // mp4 を選んで変換すると、映像を捨てて MP3 にエンコードし、元のファイル名.mp3 でダウンロードできること
  it('converts mp4 files to mp3', async () => {
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    Object.defineProperty(file, 'arrayBuffer', {
      configurable: true,
      value: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer),
    });

    render(<Mp4ToMp3Converter />);

    await userEvent.upload(screen.getByLabelText('File Upload'), file);
    await userEvent.click(screen.getByRole('button', { name: 'Convert to MP3' }));

    await waitFor(() => {
      expect(ffmpegMocks.exec).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /Download clip\.mp3/ })).toBeInTheDocument();
    });

    const args = ffmpegMocks.exec.mock.calls[0]?.[0];
    expect(args).toContain('-vn');
    expect(args).toContain('libmp3lame');
    expect(args).toContain('output.mp3');
  });

  // 表示した時点で ffmpeg の読み込みを始めること
  it('starts loading ffmpeg as soon as it mounts', async () => {
    render(<Mp4ToMp3Converter />);

    await waitFor(() => {
      expect(ffmpegMocks.getFFmpeg).toHaveBeenCalled();
    });
  });
});
