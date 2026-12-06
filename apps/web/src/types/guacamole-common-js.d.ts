declare module 'guacamole-common-js' {
  class WebSocketTunnel {
    constructor(tunnelUrl: string);
  }

  class Display {
    getElement(): HTMLElement;
    scale(scale: number): void;
    getScale(): number;
    getWidth(): number;
    getHeight(): number;
    onresize: ((width: number, height: number) => void) | null;
  }

  class Mouse {
    constructor(element: HTMLElement);
    onmousedown: ((state: { x: number; y: number }) => void) | null;
    onmouseup: ((state: { x: number; y: number }) => void) | null;
    onmousemove: ((state: { x: number; y: number }) => void) | null;
  }

  class Keyboard {
    constructor(element: HTMLElement | Document);
    onkeydown: ((keysym: number) => boolean | void) | null;
    onkeyup: ((keysym: number) => void) | null;
  }

  class OutputStream {
    onack: ((status: { code: number; message?: string }) => void) | null;
  }

  class InputStream {
    onblob: ((data: string) => void) | null;
    onend: (() => void) | null;
  }

  class ArrayBufferWriter {
    constructor(stream: OutputStream);
    sendData(data: ArrayBuffer): void;
    sendEnd(): void;
    onack: ((status: { code: number; message?: string }) => void) | null;
  }

  class BlobReader {
    constructor(stream: InputStream, mimetype: string);
    onend: (() => void) | null;
    getBlob(): Blob;
  }

  class Client {
    constructor(tunnel: WebSocketTunnel);
    connect(data?: string): void;
    disconnect(): void;
    getDisplay(): Display;
    sendMouseState(state: unknown): void;
    sendKeyEvent(pressed: number, keysym: number): void;
    sendSize(width: number, height: number): void;
    createFileStream(mimetype: string, filename: string): OutputStream;
    onstatechange: ((state: number) => void) | null;
    onerror: ((status: { code: number; message?: string }) => void) | null;
    onfile: ((stream: InputStream, mimetype: string, filename: string) => void) | null;
  }

  const Guacamole: {
    WebSocketTunnel: typeof WebSocketTunnel;
    Client: typeof Client;
    Mouse: typeof Mouse;
    Keyboard: typeof Keyboard;
    ArrayBufferWriter: typeof ArrayBufferWriter;
    BlobReader: typeof BlobReader;
  };

  export default Guacamole;
}
