(() => {
  const input = document.querySelector('#files');
  const stage = document.querySelector('#stage');
  const exportBtn = document.querySelector('#export');
  const topInput = document.querySelector('#top');
  const bottomInput = document.querySelector('#bottom');
  const ratioInput = document.querySelector('#ratio');
  const topVal = document.querySelector('#topVal');
  const bottomVal = document.querySelector('#bottomVal');
  const ratioVal = document.querySelector('#ratioVal');
  const count = document.querySelector('#count');
  const clear = document.querySelector('#clear');

  let source = null;
  let canvas = null;
  let activeUrl = null;
  let loadToken = 0;

  function receiveFile(file) {
    const token = ++loadToken;
    if (!file) {
      count.textContent = '相册没有返回文件';
      return;
    }
    count.textContent =
      '已选中：' + (file.name || '图片') + ' · ' + Math.round(file.size / 1024) + ' KB（正在读取）';
    stage.innerHTML = '<p class="empty">图片已选中，正在加载...</p>';
    exportBtn.disabled = true;
    source = null;
    canvas = null;

    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }

    activeUrl = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      if (token !== loadToken) return;
      if (!im.naturalWidth || !im.naturalHeight) {
        count.textContent = '图片尺寸读取失败';
        return;
      }
      source = im;
      count.textContent = (file.name || '图片') + ' · ' + im.naturalWidth + '×' + im.naturalHeight;
      draw();
    };
    im.onerror = () => {
      if (token !== loadToken) return;
      source = null;
      canvas = null;
      count.textContent = '图片解码失败（' + (file.type || '未知格式') + '）';
      stage.innerHTML =
        '<p class="empty">相册已把文件交给网页，但浏览器解码失败。请尝试 JPG/PNG 格式。</p>';
    };
    im.src = activeUrl;
  }

  // 在拼接缝处做柔和羽化，消除生硬断层
  function drawFeatheredStrip(ctx, img, srcY, dstY, width, height, fadeToBottom) {
    if (height <= 0) return;
    const temp = document.createElement('canvas');
    temp.width = width;
    temp.height = height;
    const tctx = temp.getContext('2d');
    if (!tctx) return;

    tctx.drawImage(img, 0, srcY, width, height, 0, 0, width, height);
    tctx.globalCompositeOperation = 'destination-in';
    const grad = tctx.createLinearGradient(0, 0, 0, height);
    if (fadeToBottom) {
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
    }
    tctx.fillStyle = grad;
    tctx.fillRect(0, 0, width, height);

    ctx.drawImage(temp, 0, dstY);
  }

  input.addEventListener('click', () => {
    input.value = '';
    count.textContent = '相册已打开，选中图片后请点「添加/完成」返回';
  });

  input.addEventListener('change', (e) => {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    if (!file) {
      count.textContent = '选择器已返回，但没有交付图片（文件为空）';
      return;
    }
    receiveFile(file);
  });

  input.addEventListener('cancel', () => {
    count.textContent = '已取消选择';
  });

  window.addEventListener('pageshow', () => {
    if (!source && count.textContent.includes('相册已打开')) {
      count.textContent = '网页已恢复，但没有收到图片；请重新选择并确认';
    }
  });

  clear.onclick = () => {
    loadToken++;
    source = null;
    canvas = null;
    input.value = '';
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }
    count.textContent = '尚未导入';
    stage.innerHTML = '<p class="empty">选择一张很长的截图，开始收起中间空白。</p>';
    exportBtn.disabled = true;
  };

  [topInput, bottomInput, ratioInput].forEach((el) => el.addEventListener('input', draw));

  function draw() {
    try {
      topVal.textContent = topInput.value + '%';
      bottomVal.textContent = bottomInput.value + '%';
      ratioVal.textContent = ratioInput.value + '%';

      if (!source) {
        exportBtn.disabled = true;
        return;
      }

      const H = source.naturalHeight;
      const W = source.naturalWidth;
      let topH = Math.round((H * Number(topInput.value)) / 100);
      let bottomH = Math.round((H * Number(bottomInput.value)) / 100);

      if (topH + bottomH > H - 20) {
        bottomH = Math.max(0, H - 20 - topH);
        bottomInput.value = Math.round((bottomH / H) * 100);
        bottomVal.textContent = bottomInput.value + '%';
      }

      const middleH = H - topH - bottomH;
      const keep = 1 - Number(ratioInput.value) / 100;
      const scaledMiddle = Math.max(1, Math.round(middleH * keep));
      const outH = topH + scaledMiddle + bottomH;

      if (W * outH > 120e6) {
        stage.innerHTML = '<p class="empty">图片尺寸过大，无法安全预览。请使用较小图片。</p>';
        exportBtn.disabled = true;
        return;
      }

      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('当前浏览器无法创建画布');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // 1. 绘制顶部、压缩后的中间原图、底部
      if (topH > 0) {
        ctx.drawImage(source, 0, 0, W, topH, 0, 0, W, topH);
      }
      ctx.drawImage(source, 0, topH, W, middleH, 0, topH, W, scaledMiddle);
      if (bottomH > 0) {
        ctx.drawImage(source, 0, H - bottomH, W, bottomH, 0, topH + scaledMiddle, W, bottomH);
      }

      // 2. 在上下接缝处做柔和羽化，让渐变自然融合
      const feather = Math.min(48, Math.floor(scaledMiddle / 2), Math.floor(middleH / 2));
      if (feather > 2) {
        if (topH > 0 && topH + feather <= H) {
          drawFeatheredStrip(ctx, source, topH, topH, W, feather, true);
        }
        if (bottomH > 0 && H - bottomH - feather >= 0) {
          drawFeatheredStrip(
            ctx,
            source,
            H - bottomH - feather,
            topH + scaledMiddle - feather,
            W,
            feather,
            false
          );
        }
      }

      stage.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'canvas-wrap';
      wrap.append(canvas);

      const mark = document.createElement('div');
      mark.className = 'selection';
      mark.style.top = (topH / outH) * 100 + '%';
      mark.style.height = (scaledMiddle / outH) * 100 + '%';
      mark.title = '中间压缩区';
      wrap.append(mark);

      stage.append(wrap);
      exportBtn.disabled = false;
      count.textContent = W + ' × ' + H + ' px → ' + W + ' × ' + outH + ' px';
    } catch (err) {
      canvas = null;
      exportBtn.disabled = true;
      stage.innerHTML =
        '<p class="empty">预览失败：' + (err && err.message ? err.message : '未知错误') + '</p>';
      console.error(err);
    }
  }

  exportBtn.onclick = () => {
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        count.textContent = '导出失败';
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'winter-shortened.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  };
})();