const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('instalacao', {
 ler: () => ipcRenderer.invoke('instalacao:ler'),
 salvar: value => ipcRenderer.invoke('instalacao:salvar', value),
 testar: value => ipcRenderer.invoke('instalacao:testar', value)
});
