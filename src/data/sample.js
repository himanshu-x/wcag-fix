export const SAMPLE = {
  "App.tsx": `import React, { useState } from 'react';
import './App.css';

function App() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div>
      <div onClick={() => setIsOpen(!isOpen)}
        style={{cursor:'pointer',background:'#ff6b6b',padding:'10px'}}>
        Menu
      </div>
      <img src="/hero.jpg" />
      <div class="card">
        <div onClick={() => alert('clicked')}
          style={{color:'#999',background:'#fff'}}>
          <i class="icon-close" />
        </div>
        <input placeholder="Search..." />
        <div tabindex="0" onClick={handleSearch}>Search</div>
      </div>
      <div>
        <h1>Welcome</h1>
        <h4>Subtitle here</h4>
        <p>Some content goes here.</p>
      </div>
      <video src="/promo.mp4" autoplay />
      <table>
        <tr><td>Name</td><td>Email</td><td>Role</td></tr>
        <tr><td>Alice</td><td>alice@co.com</td><td>Admin</td></tr>
        <tr><td>Bob</td><td>bob@co.com</td><td>User</td></tr>
      </table>
      {isOpen && (
        <div style={{position:'fixed',top:0,left:0,
          width:'100%',height:'100%',background:'rgba(0,0,0,0.5)'}}>
          <div>
            <h2>Dialog Title</h2>
            <p>Dialog content here.</p>
            <button />
          </div>
        </div>
      )}
    </div>
  );
}
export default App;`,

  "Header.tsx": `import React from 'react';

const Header = ({ user, onLogout }) => {
  return (
    <header>
      <div class="logo">
        <img src="/logo.png" />
        <span>MyApp</span>
      </div>
      <nav>
        <a href="/">Home</a>
        <a href="/about">About</a>
        <a href="#" onClick={() => {}}>Logout</a>
        <a href="https://external.com" target="_blank">External</a>
      </nav>
      <div class="user-menu">
        <div onClick={() => {}} class="avatar">
          {user?.initials}
        </div>
        <span onClick={() => onLogout()} style={{cursor:'pointer'}}>Sign Out</span>
      </div>
    </header>
  );
};
export default Header;`,

  "LoginForm.tsx": `import React, { useState } from 'react';

const LoginForm = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }
  };

  return (
    <div class="login-form">
      <h2>Sign In</h2>
      {error && <div style={{color:'red'}}>{error}</div>}
      <div>
        <input type="email" value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="Email address" required />
      </div>
      <div>
        <input type="password" value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Password" required />
      </div>
      <div onClick={handleSubmit}
        style={{background:'blue',color:'white',
          padding:'10px',cursor:'pointer'}}>
        Sign In
      </div>
      <a href="#" onClick={() => {}}>Forgot password?</a>
    </div>
  );
};
export default LoginForm;`,

  "Dashboard.html": `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
</head>
<body>
  <nav>
    <a href="/">Home</a>
    <a href="/reports">Reports</a>
  </nav>
  <h1>Dashboard</h1>
  <h4>Account Overview</h4>
  <div id="panel" class="card">
    <input type="email" placeholder="Email" required />
    <input type="tel" placeholder="Phone" />
    <button />
    <div tabindex="5" onclick="doSomething()">Click me</div>
  </div>
  <div id="panel" class="sidebar">
    <p style="outline: none">Some text</p>
  </div>
</body>
</html>`,
};
