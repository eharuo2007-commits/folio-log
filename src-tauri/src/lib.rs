use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};

struct OAuthLoopbackState {
    listener: Mutex<Option<TcpListener>>,
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h1), Some(h2)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((h1 << 4) | h2) as u8);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn extract_query_param(request_line: &str, key: &str) -> Option<String> {
    let path = request_line.split_whitespace().nth(1)?;
    let query = path.split_once('?')?.1;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(percent_decode(v));
            }
        }
    }
    None
}

#[tauri::command]
fn prepare_oauth_loopback(state: tauri::State<'_, OAuthLoopbackState>) -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Não foi possível iniciar servidor local OAuth: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Falha ao obter porta local OAuth: {e}"))?
        .port();
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Falha ao configurar socket OAuth: {e}"))?;

    let mut guard = state
        .listener
        .lock()
        .map_err(|_| "Falha ao travar estado OAuth.".to_string())?;
    *guard = Some(listener);
    Ok(port)
}

#[tauri::command]
async fn wait_oauth_callback(
    state: tauri::State<'_, OAuthLoopbackState>,
) -> Result<String, String> {
    let listener = {
        let mut guard = state
            .listener
            .lock()
            .map_err(|_| "Falha ao acessar estado OAuth.".to_string())?;
        guard
            .take()
            .ok_or_else(|| "Servidor OAuth não foi inicializado.".to_string())?
    };

    tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(180);

        loop {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = [0u8; 4096];
                    let bytes_read = stream.read(&mut buf).unwrap_or(0);
                    let request = String::from_utf8_lossy(&buf[..bytes_read]);
                    let first_line = request.lines().next().unwrap_or("");

                    // Ignora requisições secundárias como /favicon.ico
                    if first_line.contains("favicon.ico") {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                        continue;
                    }

                    if let Some(error) = extract_query_param(first_line, "error") {
                        let html = "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Folio Log</title><style>body{font-family:system-ui,sans-serif;background:#0d1117;color:#e6edf3;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}.card{background:#151b23;border:1px solid #38465c;border-radius:16px;padding:28px;max-width:420px}</style></head><body><div class=\"card\"><h2>Autorização cancelada</h2><p>Você pode fechar esta aba e voltar para o Folio Log.</p></div></body></html>";
                        let response = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            html.len(),
                            html
                        );
                        let _ = stream.write_all(response.as_bytes());
                        return Err(format!("Autorização Google recusada: {error}"));
                    }

                    if let Some(code) = extract_query_param(first_line, "code") {
                        let html = "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Folio Log</title><style>body{font-family:system-ui,sans-serif;background:#0d1117;color:#e6edf3;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}.card{background:#151b23;border:1px solid #3fb950;border-radius:16px;padding:28px;max-width:420px}h2{color:#3fb950;margin-top:0}</style></head><body><div class=\"card\"><h2>Google Drive conectado!</h2><p>Sua biblioteca do Folio Log foi vinculada. Pode fechar esta aba e voltar para o aplicativo.</p></div></body></html>";
                        let response = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            html.len(),
                            html
                        );
                        let _ = stream.write_all(response.as_bytes());
                        return Ok(code);
                    }

                    let _ = stream.write_all(b"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n");
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    if Instant::now() >= deadline {
                        return Err("Tempo esgotado aguardando o login no navegador.".to_string());
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
                Err(e) => {
                    return Err(format!("Erro ao receber retorno do Google OAuth: {e}"));
                }
            }
        }
    })
    .await
    .map_err(|e| format!("Falha interna na tarefa OAuth: {e}"))?
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Apenas URLs https:// podem ser abertas externamente.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o navegador no Windows: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o navegador no macOS: {e}"))?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o navegador no Linux: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "android")]
    {
        Err("Use window.FolioAndroid.openExternalUrl no Android.".to_string())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OAuthLoopbackState {
            listener: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            prepare_oauth_loopback,
            wait_oauth_callback,
            open_external_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running folio-log application");
}
