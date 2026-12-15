(function(root){
 'use strict';
 if(new URLSearchParams(location.search).get('evaluation')!=='1')return;
 root.UsabilityVideoSave=async session=>{
  if(!session.usability.video_heatmap_disponible)return;
  const status=await root.EvaluationArchive.api('status?'+new URLSearchParams({pid:session.pid,session_id:session.id}));
  if(status.files.some(f=>/^video_heatmap\.(webm|mp4)$/.test(f)))return;
  root.UsabilityStudy.flash('Codificando vídeo global después de las tareas. Mantén esta pestaña visible; puedes cancelar.');
  const blob=await root.SessionReplay.exportHeat(session);
  await root.EvaluationArchive.video(session,blob,'heatmap');
 };
 const button=document.createElement('button');button.dataset.evaluationUi='';button.id='protocol-save-heat';button.className='toolbar-option';button.textContent='Guardar vídeo con mapa de calor';button.onclick=()=>{document.getElementById('toolbar-menu')?.hidePopover?.();root.EvaluationArchive.save().catch(e=>root.UsabilityStudy.flash(e.message));};document.getElementById('toolbar-menu')?.append(button);
})(window);
