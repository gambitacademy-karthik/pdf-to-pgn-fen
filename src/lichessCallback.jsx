import { createRoot } from 'react-dom/client'
import './index.css'
import './lichessImport.css'
import LichessCallbackApp from './LichessCallbackApp.jsx'

createRoot(document.getElementById('root')).render(<LichessCallbackApp />)