const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('restaurante', {
  painel: () => ipcRenderer.invoke('restaurante:painel'),
  request: request => ipcRenderer.invoke('restaurante:api', request)
});


contextBridge.exposeInMainWorld('instalacao', {
 ler: () => ipcRenderer.invoke('instalacao:ler'),
 salvar: value => ipcRenderer.invoke('instalacao:salvar', value),
 testar: value => ipcRenderer.invoke('instalacao:testar', value)
});
