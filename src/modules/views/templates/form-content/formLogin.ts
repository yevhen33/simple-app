export const loginContent = `
  <div class="form-img"><img src="./img/not-foto.png" alt=""></div>
  <div class="form-input">
    <label for="login">Login:</label>
    <input type="email" name="login" id="login" placeholder="E-mail*" autocomplete="username" data-validate="required, email">
    <div class="input-error">Incorrect filing</div>
  </div>
  <div class="form-input">
    <label for="password">Password:</label>
    <input type="password" name="password" id="password" placeholder="Password*" autocomplete="current-password" data-validate="required">
    <i class="eye" id="togglePassword"><img src="./img/eye.png" alt="Show password"/></i>
    <div class="input-error">Incorrect filing</div>
  </div>
  <a class="form-forgot" href="#forgot">Forgot password?</a>`;
