import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'

// Canvas không tự kích hoạt tải font: nạp trước (kèm ký tự tiếng Việt để lấy đúng subset).
for (const w of [400, 500, 700]) {
  void document.fonts.load(`${w} 16px "Be Vietnam Pro"`, 'Tiêu đề ắằẳẵặ ềểễệ ơờở ưừử')
}

createRoot(document.getElementById('root') as HTMLElement).render(<App />)
